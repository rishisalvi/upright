import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'

/** Tests use a copy of Electron that macOS treats as a background app: no Dock icon and no taking focus. */
export default function setup() {
  const app = 'dist/test/Electron.app'
  if (existsSync(app)) return
  mkdirSync('dist/test', { recursive: true })
  try {
    execFileSync('cp', ['-Rc', 'node_modules/electron/dist/Electron.app', app])
    execFileSync('plutil', ['-replace', 'LSUIElement', '-bool', 'true', `${app}/Contents/Info.plist`])
    execFileSync('plutil', ['-replace', 'CFBundleIdentifier', '-string', 'com.upright.test', `${app}/Contents/Info.plist`])
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'ignore' })
  } catch (error) {
    rmSync('dist/test', { recursive: true, force: true })
    throw error
  }
}
