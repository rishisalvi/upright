import { expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Reaction } from '../src/shared/alerts'
import type { State } from '../src/shared/tracker'
import { frameIn, launch, profile } from './launch'

/** Each test gets its own Upright, watching, calibrated and silent, so they can run side by side. */
async function start() {
  const upright = await launch()
  const reasons: string[] = []
  upright.app.on('console', (m) => {
    const why = m.text().match(/^Unlocked: (\w+)/)?.[1]
    if (why) reasons.push(why)
  })
  await (await upright.windowNamed('detector')).waitForLoadState()
  // The tests speak for the detector, so the real one must be silent.
  await upright.app.evaluate(async ({ BrowserWindow }) => {
    const all = BrowserWindow.getAllWindows()
    await all.find((w) => w.webContents.getURL().endsWith('#detector'))!.loadURL('about:blank')
    all.find((w) => w.webContents.getURL().endsWith('#live'))?.close()
  })
  await upright.deliver({ type: 'update', data: { on: true, profiles: [profile], active: 0 } })
  await upright.deliver({ type: 'camera', camera: { status: 'on', id: 'gone', devices: [] } })

  const overlays = () =>
    upright.app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .filter((w) => w.webContents.getURL().endsWith('#lock'))
        .map((w) => ({ bounds: w.getBounds(), top: w.isAlwaysOnTop(), everywhere: w.isVisibleOnAllWorkspaces() }))
    )
  const frame = (state: State) => upright.deliver({ type: 'frame', frame: frameIn(state) })
  const react = (slouching: Reaction) =>
    upright.deliver({
      type: 'update',
      data: { settings: { ...DEFAULT_SETTINGS, delaySec: 0, reactions: { slouching, too_close: 'off' } } }
    })

  return {
    ...upright,
    overlays,
    frame,
    react,
    async lock() {
      await react('lock')
      await frame('slouching')
      await vi.waitFor(async () => {
        const all = await overlays()
        expect(all.length > 0).toBe(true)
      }, 5000)
    },
    /** Sends a frame every 200 ms, like a working detector. */
    keepSending: (state: State) =>
      upright.app.evaluate(({ ipcMain }, f) => {
        const g = globalThis as unknown as { sending?: NodeJS.Timeout }
        clearInterval(g.sending)
        g.sending = setInterval(
          () => ipcMain.emit('message', { senderFrame: { url: 'app://bundle/' } }, { type: 'frame', frame: f }),
          200
        )
      }, frameIn(state)),
    key: (type: 'keyDown' | 'keyUp') =>
      upright.app.evaluate(({ BrowserWindow }, type) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('#lock'))!
          .webContents.sendInputEvent({ type, keyCode: 'Escape' })
      }, type),
    async released(why: string) {
      await vi.waitFor(async () => expect(await overlays()).toEqual([]), 6000)
      expect(reasons).toEqual([why])
    }
  }
}
type Upright = Awaited<ReturnType<typeof start>>

const it = test.extend<{ p: Upright }>({
  p: async ({}, use) => {
    const p = await start()
    await use(p)
    await p.stop()
  }
}).concurrent

it('covers every display, above everything, on every space', async ({ p }) => {
  await p.lock()
  const displays = await p.app.evaluate(({ screen }) => screen.getAllDisplays().map((d) => d.bounds))
  expect(await p.overlays()).toEqual(
    displays.map((bounds) => ({ bounds, top: true, everywhere: true }))
  )
}, 20_000)

it('good posture for 3 s releases, and it does not lock again at once', async ({ p }) => {
  await p.lock()
  await p.keepSending('good')
  await p.released('held_good')
  await p.keepSending('slouching')
  await new Promise((r) => setTimeout(r, 1000))
  expect(await p.overlays()).toEqual([])
}, 20_000)

it('holding Esc for 3 s releases, a tap does not', async ({ p }) => {
  await p.lock()
  await p.keepSending('slouching')
  await p.key('keyDown')
  await p.key('keyUp')
  await new Promise((r) => setTimeout(r, 3500))
  expect((await p.overlays()).length).toBeGreaterThan(0)
  await p.key('keyDown')
  await p.released('escape')
}, 20_000)

it('Esc still works when the lock page itself has frozen', async ({ p }) => {
  await p.lock()
  await p.keepSending('slouching')
  const page = await p.windowNamed('lock')
  void page.evaluate(() => { for (;;); }).catch(() => {})
  await new Promise((r) => setTimeout(r, 300))
  await p.key('keyDown')
  await p.released('escape')
}, 20_000)

const CAUSES: [string, (p: Upright) => Promise<unknown>][] = [
  ['away', (p) => p.frame('away')],
  ['low_confidence', (p) => p.frame('low_confidence')],
  ['camera', (p) => p.deliver({ type: 'camera', camera: { status: 'disconnected', id: null, devices: [] } })],
  ['paused', (p) => p.deliver({ type: 'update', data: { on: false } })],
  ['paused', (p) => p.app.evaluate(({ powerMonitor }) => void powerMonitor.emit('suspend'))],
  ['no_signal', async () => {}],
  ['overlay_failed', (p) => p.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#lock'))!.webContents.forcefullyCrashRenderer()
  })]
]
for (const [why, cause] of CAUSES) {
  it(`${why} releases`, async ({ p }) => {
    await p.lock()
    await cause(p)
    await p.released(why)
  }, 20_000)
}

it('2 minutes releases', async ({ p }) => {
  await p.lock()
  await p.keepSending('slouching')
  await p.app.evaluate(() => {
    const now = performance.now.bind(performance)
    performance.now = () => now() + 120_000
  })
  await p.released('timeout')
}, 20_000)

it('quitting works while locked', async ({ p }) => {
  await p.lock()
  await p.keepSending('slouching')
  const exited = new Promise((done) => p.app.process().once('exit', done))
  void p.app.evaluate(({ app }) => app.quit()).catch(() => {})
  expect(await exited).toBe(0)
}, 20_000)

it('if Upright itself freezes while locked, it is ended', async ({ p }) => {
  await p.lock()
  const exited = new Promise((done) => p.app.process().once('exit', (_code, signal) => done(signal)))
  void p.app.evaluate(() => { setTimeout(() => { for (;;); }, 0) }).catch(() => {})
  expect(await exited).toBe('SIGKILL')
}, 20_000)

it('escalate notifies first', async ({ p }) => {
  await p.react('escalate')
  await p.frame('slouching')
  await p.frame('slouching')
  expect(await p.overlays()).toEqual([])
}, 20_000)
