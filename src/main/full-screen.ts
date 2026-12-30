import { execFile } from 'node:child_process'
import { screen, type Rectangle } from 'electron'
import { coversDisplay, type WindowInfo } from '../shared/full-screen'

// macOS gives out window sizes, though not titles or contents, without any permission.
const SCRIPT = `
ObjC.import('CoreGraphics'); ObjC.import('AppKit')
const front = $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier
const onScreen = 1
JSON.stringify(ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(onScreen, 0))).map((w) => ({
  front: w.kCGWindowOwnerPID === front,
  menuBar: w.kCGWindowOwnerName === 'Window Server' && w.kCGWindowLayer === 24,
  x: w.kCGWindowBounds.X, y: w.kCGWindowBounds.Y, width: w.kCGWindowBounds.Width, height: w.kCGWindowBounds.Height
})))`

/** Whether the app in front fills a display. False when macOS will not say. */
export function isFullScreen(): Promise<boolean> {
  const displays: Rectangle[] = screen.getAllDisplays().map((d) => d.bounds)
  return new Promise((resolve) =>
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', SCRIPT], { timeout: 3000 }, (error, out) => {
      if (error) {
        console.error('Full screen check failed:', error.message)
        return resolve(false)
      }
      resolve(coversDisplay(JSON.parse(out) as WindowInfo[], displays))
    })
  )
}
