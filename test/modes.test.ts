import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/shared/alerts'
import type { Data } from '../src/shared/ipc'
import type { State } from '../src/shared/tracker'
import { frameIn, launch, profile } from './launch'

const settings = { ...DEFAULT_SETTINGS, delaySec: 0, cooldownSec: 0 }

async function start() {
  const upright = await launch()
  const live = await upright.windowNamed('live')
  await live.getByText('Camera off', { exact: true }).waitFor()
  await (await upright.windowNamed('detector')).waitForLoadState()
  await upright.app.evaluate(async ({ BrowserWindow, Notification }) => {
    const g = globalThis as unknown as { shown: string[] }
    g.shown = []
    Notification.prototype.show = function () {
      g.shown.push(this.title)
    }
    // The tests speak for the detector, so the real one must be silent.
    await BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#detector'))!.loadURL('about:blank')
  })
  const file = (name: string) => path.join(upright.userData, name)
  const set = (data: Partial<Data>) => upright.deliver({ type: 'update', data })
  await set({ on: true, profiles: [profile], active: 0, settings })
  await upright.deliver({ type: 'camera', camera: { status: 'on', id: 'gone', devices: [] } })
  return {
    ...upright,
    live,
    set,
    file,
    saved: () => JSON.parse(readFileSync(file('upright.json'), 'utf8')) as Data,
    slouch: () => upright.deliver({ type: 'frame', frame: frameIn('slouching') }),
    shown: () => upright.app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown),
    fullScreen: (value: boolean) =>
      upright.app.evaluate((_e, v) => void ((globalThis as { fullScreen?: boolean }).fullScreen = v), value)
  }
}
const it = test.extend<{ p: Awaited<ReturnType<typeof start>> }>({
  p: async ({}, use) => {
    const p = await start()
    await use(p)
    await p.stop()
  }
}).concurrent

const SLOUCH = 'You have been slouching'

it('meeting mode never notifies, work mode does', async ({ p }) => {
  await p.set({ mode: 'meeting' })
  await p.slouch()
  expect(await p.shown()).toEqual([])
  await p.set({ mode: 'work' })
  await p.slouch()
  expect(await p.shown()).toEqual([SLOUCH])
}, 20_000)

it('game mode holds a notification until the game leaves full screen', async ({ p }) => {
  await p.fullScreen(true)
  await p.set({ mode: 'game' })
  await p.slouch()
  await new Promise((r) => setTimeout(r, 5500))
  expect(await p.shown()).toEqual([])
  await p.fullScreen(false)
  await vi.waitFor(async () => expect(await p.shown()).toEqual([SLOUCH]), 7000)
}, 30_000)

it('game mode forgets a held alert once posture is good', async ({ p }) => {
  await p.fullScreen(true)
  await p.set({ mode: 'game' })
  await p.slouch()
  await p.deliver({ type: 'frame', frame: frameIn('good') })
  await p.fullScreen(false)
  await new Promise((r) => setTimeout(r, 6000))
  expect(await p.shown()).toEqual([])
}, 30_000)

it('snooze turns the camera off, then coaching resumes by itself', async ({ p }) => {
  const title = p.live.getByRole('heading', { level: 1 })
  await p.set({ snoozeUntil: Date.now() + 2000 })
  await p.deliver({ type: 'camera', camera: { status: 'off', id: null, devices: [] } })
  await vi.waitFor(async () => expect(await title.innerText()).toBe('Snoozed'))
  await p.slouch()
  expect(await p.shown()).toEqual([])
  await vi.waitFor(() => expect(p.saved().snoozeUntil).toBeNull(), 9000)
  expect(p.saved().on).toBe(true)
}, 30_000)

it('history is saved on quitting and holds only totals', async ({ p }) => {
  for (let i = 0; i < 4; i++) {
    await p.slouch()
    await new Promise((r) => setTimeout(r, 200))
  }
  await p.app.close()
  const [day] = Object.values(JSON.parse(readFileSync(p.file('history.json'), 'utf8')) as object)
  const [hour] = Object.values(day as Record<string, number[]>)
  expect(hour).toHaveLength(3)
  expect(hour![0]).toBe(0)
  expect(hour![1]).toBeGreaterThan(0.5)
}, 20_000)

it('force mode keeps a pop-up open until posture is good, and never takes focus', async ({ p }) => {
  const popup = () => p.find('popup')
  const open = () => vi.waitFor(() => popup() ?? Promise.reject(new Error('no pop-up')), 5000)
  const closed = () => vi.waitFor(() => expect(popup()).toBeUndefined(), 12_000)
  const say = (state: State) => p.deliver({ type: 'frame', frame: frameIn(state) })
  await say('slouching')
  expect(popup()).toBeUndefined() // off by default
  expect(await p.shown()).toEqual([SLOUCH])

  await p.live.getByRole('button', { name: 'Settings' }).click()
  await p.live.getByLabel('Force mode').click()
  await vi.waitFor(() => expect(p.saved().settings.force).toBe(true))
  await say('slouching')
  const page = await open()
  await page.getByRole('heading', { name: 'Lift your head and let your shoulders drop' }).waitFor()
  await say('slouching')
  expect(popup()).toBe(page)
  expect(await p.shown()).toEqual([SLOUCH]) // no notification on top
  expect(
    await p.app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#popup'))!
      return [win.isFocusable(), win.isAlwaysOnTop()]
    })
  ).toEqual([false, true])
  await say('good')
  await closed()

  // Every other way it must go away
  const ways: (() => Promise<unknown>)[] = [
    () => say('away'),
    () => p.set({ settings: { ...settings, force: false } }),
    () => p.set({ mode: 'meeting' }),
    () => p.set({ on: false }),
    () => p.deliver({ type: 'camera', camera: { status: 'busy', id: 'gone', devices: [] } }),
    async () => {} // the detector falls silent
  ]
  for (const way of ways) {
    await p.set({ on: true, mode: 'work', settings: { ...settings, force: true } })
    await p.deliver({ type: 'camera', camera: { status: 'on', id: 'gone', devices: [] } })
    await say('slouching')
    await open()
    await way()
    await closed()
  }

  await p.set({ settings: { ...settings, force: true } })
  await say('slouching')
  await open()
  const exited = new Promise((done) => p.app.process().once('exit', done))
  await p.app.evaluate(({ app }) => app.quit()).catch(() => {})
  expect(await exited).toBe(0) // it does not hold up quitting
}, 60_000)

it('delete removes everything', async ({ p }) => {
  expect(existsSync(p.file('upright.json'))).toBe(true)
  await p.deliver({ type: 'delete-all' })
  for (const name of ['upright.json', 'history.json']) expect(existsSync(p.file(name))).toBe(false)
}, 20_000)

it('the desk guide turns your numbers into an instruction', async ({ p }) => {
  await p.live.getByRole('button', { name: 'Desk setup' }).click()
  await p.live.getByRole('heading', { name: 'Set up your desk' }).waitFor()
  await p.live.getByLabel('Eyes above desk').fill('45')
  await p.live.getByLabel('Screen top above desk').fill('20')
  await p.live.getByLabel('Height of the screen itself').focus()
  await p.live.getByRole('heading', { name: 'Raise screen 13 cm' }).waitFor()
  await p.live.getByLabel('Eyes above desk').fill('500') // out of range, so not saved
  await p.live.getByLabel('Screen top above desk').focus()
  expect(p.saved().profiles[0]).toMatchObject({ eyeHeightCm: 45, screenTopCm: 20 })
}, 20_000)

it('a hotkey can be recorded and cleared', async ({ p }) => {
  await p.live.getByRole('button', { name: 'Settings' }).click()
  const button = p.live.getByRole('button', { name: /^Next mode/ })
  await button.click()
  await button.press('Control+Alt+KeyJ')
  await vi.waitFor(() => expect(p.saved().settings.hotkeys.mode).toBe('Control+Alt+J'))
  await button.click()
  await button.press('Backspace')
  await vi.waitFor(() => expect(p.saved().settings.hotkeys.mode).toBe(''))
}, 20_000)
