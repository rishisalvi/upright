import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/shared/alerts'
import type { Data } from '../src/shared/ipc'
import { frameIn, launch, profile } from './launch'

let upright: Awaited<ReturnType<typeof launch>>
let app: typeof upright.app
let windowNamed: typeof upright.windowNamed
let deliver: typeof upright.deliver
let server: Server
let hits = 0

const saved = () => JSON.parse(readFileSync(path.join(upright.userData, 'upright.json'), 'utf8')) as Data
const shown = () => app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown)

beforeAll(async () => {
  server = createServer((_req, res) => {
    hits++
    res.setHeader('access-control-allow-origin', '*').end('reached')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  upright = await launch()
  ;({ app, windowNamed, deliver } = upright)
  await app.evaluate(({ Notification }) => {
    const g = globalThis as unknown as { shown: string[] }
    g.shown = []
    Notification.prototype.show = function () {
      g.shown.push(this.body)
    }
  })
}, 30_000)

afterAll(async () => {
  await upright?.stop()
  server?.close()
})

test('uses the throwaway data folder', async () => {
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toBe(upright.userData)
})

test('opens the live view when uncalibrated, with the camera off', async () => {
  const live = await windowNamed('live')
  await live.getByText('Camera off', { exact: true }).waitFor()
  expect(await live.evaluate(() => document.querySelector('video')!.srcObject)).toBeNull()
})

test('detects in the background and releases the camera when paused', async () => {
  const live = await windowNamed('live')
  const detector = await windowNamed('detector')
  await detector.evaluate(() => {
    const w = window as unknown as { tracks: MediaStreamTrack[] }
    w.tracks = []
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (c) => {
      const stream = await open(c)
      w.tracks.push(...stream.getTracks())
      return stream
    }
  })
  const states = () =>
    detector.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.map((t) => t.readyState))

  await live.getByRole('button', { name: 'Turn camera on' }).click()
  // The fake camera shows a test pattern, so a finished analysis finds nobody.
  await live.getByText('No one in view').waitFor({ timeout: 20_000 })
  expect(await states()).toEqual(['live'])
  await vi.waitFor(async () =>
    expect(await live.evaluate(() => document.querySelector('video')!.srcObject !== null)).toBe(true)
  )

  await live.getByRole('button', { name: 'Turn camera off' }).click()
  await live.getByText('Camera off', { exact: true }).waitFor()
  await vi.waitFor(async () => expect(await states()).toEqual(['ended']))
  expect(await live.evaluate(() => document.querySelector('video')!.srcObject)).toBeNull()
}, 30_000)

test('sleep and screen lock pause the camera and waking resumes it', async () => {
  const live = await windowNamed('live')
  const power = (event: string) =>
    app.evaluate(({ powerMonitor }, e) => void powerMonitor.emit(e as 'suspend'), event)
  await live.getByRole('button', { name: 'Turn camera on' }).click()
  await live.getByText('Camera on', { exact: true }).waitFor()
  await power('lock-screen')
  await power('suspend')
  await live.getByText('Camera off', { exact: true }).waitFor()
  await power('resume') // still locked
  await live.waitForTimeout(500)
  expect(await live.getByText('Camera off', { exact: true }).count()).toBe(1)
  await power('unlock-screen')
  await live.getByText('Camera on', { exact: true }).waitFor()
}, 30_000)

test('a crashed detector comes back by itself', async () => {
  const live = await windowNamed('live')
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#detector'))!
    win.webContents.forcefullyCrashRenderer()
  })
  await live.getByRole('heading', { name: 'No camera' }).waitFor()
  await live.getByText('Camera on', { exact: true }).waitFor({ timeout: 15_000 })
  await live.getByRole('button', { name: 'Turn camera off' }).click()
  await live.getByText('Camera off', { exact: true }).waitFor()
}, 30_000)

test('closing the live view keeps Upright running and notifying', async () => {
  const live = await windowNamed('live')
  await deliver({ type: 'update', data: { on: true } })
  await live.getByText('Camera on', { exact: true }).waitFor()
  // A seat only applies to its own camera, so use the one that is really there.
  const cameraId = await live.evaluate(
    () =>
      new Promise<string>((done) => {
        window.upright.on('view', (v) => v.camera.id && done(v.camera.id))
        window.upright.send({ type: 'ready' })
      })
  )
  await deliver({
    type: 'update',
    data: { profiles: [{ ...profile, cameraId }], active: 0, settings: { ...DEFAULT_SETTINGS, delaySec: 0 } }
  })
  await live.close()

  await deliver({ type: 'frame', frame: frameIn('good') })
  expect(await shown()).toEqual([])
  await deliver({ type: 'frame', frame: frameIn('slouching') })
  await deliver({ type: 'frame', frame: frameIn('slouching') })
  await deliver({ type: 'frame', frame: frameIn('too_close', 45) })
  expect(await shown()).toEqual(['Lift your head and let your shoulders drop.', 'Sit back about 15 cm.'])
  await deliver({ type: 'update', data: { on: false } })
})

test('settings can send a test notification, and a refusal by macOS is reported everywhere', async () => {
  await deliver({ type: 'open-live' })
  const live = await windowNamed('live')
  const popover = await windowNamed('popover')
  await live.getByRole('button', { name: 'Settings' }).click()
  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = function () {
      this.emit('failed', {}, 'Notifications are not allowed for this application')
    }
  })
  await live.getByRole('button', { name: 'Send a test' }).click()
  await live.getByText('Notifications are blocked.').waitFor()
  expect(await popover.getByRole('button', { name: 'Allow them' }).count()).toBe(1)

  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = function () {
      this.emit('show', {})
    }
  })
  await live.getByRole('button', { name: 'Send a test' }).click()
  await live.getByText('Notifications are blocked.').waitFor({ state: 'detached' })
  await live.close()
})

test('closing the popover only hides it', async () => {
  const destroyed = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#popover'))!
    win.close()
    return win.isDestroyed()
  })
  expect(destroyed).toBe(false)
})

test('ignores messages from anywhere but its own pages', async () => {
  await app.evaluate(({ ipcMain }) => {
    ipcMain.emit('message', { senderFrame: { url: 'https://example.com/' } }, { type: 'delete-all' })
  })
  expect(saved().profiles).toHaveLength(1)
})

test('refuses the microphone', async () => {
  const page = await windowNamed('popover')
  const result = await page.evaluate(() =>
    navigator.mediaDevices.getUserMedia({ audio: true }).then(
      () => 'allowed',
      (e: Error) => e.name
    )
  )
  expect(result).toBe('NotAllowedError')
})

test('blocks outbound requests from the page and from the session', async () => {
  const page = await windowNamed('popover')
  const port = (server.address() as AddressInfo).port
  const url = `http://127.0.0.1:${port}/`
  expect(await (await fetch(url)).text()).toBe('reached') // the server itself works
  hits = 0

  const fromPage = await page.evaluate(
    (u) => fetch(u).then(() => 'reached', () => 'blocked'),
    url
  )
  // The session's own fetch is not subject to the page's CSP, so this tests the app-level block.
  const fromSession = await app.evaluate(
    ({ session }, u) => session.defaultSession.fetch(u).then(() => 'reached', () => 'blocked'),
    url
  )
  const mediapipeLog = await app.evaluate(({ session }) =>
    session.defaultSession
      .fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })
      .then(() => 'reached', () => 'blocked')
  )
  expect([fromPage, fromSession, mediapipeLog]).toEqual(['blocked', 'blocked', 'blocked'])
  expect(hits).toBe(0)
})

test('messages that arrive while quitting are harmless', async () => {
  const exited = new Promise((done) => app.process().once('exit', done))
  void app
    .evaluate(({ app, ipcMain, powerMonitor }, frame) => {
      const late = () => {
        for (const m of [{ type: 'frame', frame }, { type: 'ready' }, { type: 'update', data: {} }]) {
          ipcMain.emit('message', { senderFrame: { url: 'app://bundle/' } }, m)
        }
        powerMonitor.emit('resume')
      }
      app.on('window-all-closed', late)
      app.on('will-quit', late)
      app.on('quit', late)
      app.quit()
    }, frameIn('slouching'))
    .catch(() => {})
  expect(await exited).toBe(0) // an uncaught error would make this 1
})
