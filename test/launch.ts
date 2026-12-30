import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { _electron, type Page } from 'playwright-core'
import { vi } from 'vitest'
import type { Profile } from '../src/shared/calibration'
import type { Frame, ToMain } from '../src/shared/ipc'
import { readSignals } from '../src/shared/signals'
import type { State } from '../src/shared/tracker'
import recorded from './portrait-landmarks.json'

/** Starts Upright on a fake camera and a throwaway folder, so tests never touch the real calibration. */
export async function launch(prepare?: (folder: string) => void) {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'upright-test-')))
  const userData = path.join(folder, 'Upright')
  mkdirSync(userData)
  prepare?.(folder)
  const app = await _electron.launch({
    executablePath: path.resolve('dist/test/Electron.app/Contents/MacOS/Electron'),
    args: ['.', `--user-data-dir=${userData}`, '--use-fake-device-for-media-stream']
  })
  // Never a real notification or permission prompt; tests that care replace this again.
  await app.evaluate(({ Notification }) => {
    Notification.prototype.show = () => {}
  })
  app.on('console', (m) => m.text().startsWith('UNCAUGHT') && console.error(m.text()))
  const find = (name: string): Page | undefined => app.windows().find((w) => w.url().endsWith(`#${name}`))
  return {
    app,
    userData,
    find,
    windowNamed: (name: string) =>
      vi.waitFor(() => find(name) ?? Promise.reject(new Error(`no ${name} window`)), 10_000),
    /** Delivers a message the way a window would. */
    deliver: (message: ToMain) =>
      app.evaluate(({ ipcMain }, m) => {
        ipcMain.emit('message', { senderFrame: { url: 'app://bundle/index.html' } }, m)
      }, message),
    async stop() {
      await app.close().catch(() => {})
      rmSync(folder, { recursive: true, force: true })
    }
  }
}

export const profile: Profile = {
  name: 'Desk',
  cameraId: 'gone',
  distanceCm: 60,
  measured: true,
  eyeHeightCm: null,
  screenTopCm: null,
  anchor: { faceSize: 0.1163, eyeX: 0.455, eyeHeight: 0.8 },
  features: { earShoulderGap: { good: 0.638, slouch: 0.54, weight: 3 } },
  slouchEnter: 60,
  slouchLeave: 41,
  tooCloseCm: 50
}
export const frameIn = (state: State, distanceCm = 60): Frame => ({
  signals: readSignals(recorded),
  reading: { state, score: 0, distanceCm, causes: ['earShoulderGap'] },
  landmarks: null,
  ms: 0
})
