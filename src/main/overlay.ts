import { app, screen, type BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'

interface Options {
  openWindow: (page: string, options: BrowserWindowConstructorOptions) => BrowserWindow
  onEscape: (down: boolean) => void
  /** An overlay crashed or froze, so it can no longer show the way out. */
  onFailed: () => void
  /** Tests build the same windows but never show them. */
  invisible: boolean
}

/** Covers every display until `close` is called. */
export function openOverlay({ openWindow, onEscape, onFailed, invisible }: Options) {
  let windows: BrowserWindow[] = []
  let covered = ''
  let closed = false

  const focus = () => {
    if (closed || invisible) return
    app.focus({ steal: true })
    windows[0]?.focus()
  }

  function cover() {
    const displays = screen.getAllDisplays()
    const layout = JSON.stringify(displays.map((d) => [d.id, d.bounds]))
    if (closed || layout === covered) return
    covered = layout
    const old = windows
    windows = displays.map(({ bounds }) => {
      const win = openWindow('lock', {
        ...bounds,
        frame: false,
        hasShadow: false,
        roundedCorners: false,
        resizable: false,
        movable: false,
        minimizable: false,
        closable: false, // Cmd+W; the emergency exit is Esc
        fullscreenable: false,
        enableLargerThanScreen: true,
        skipTaskbar: true
      })
      win.setAlwaysOnTop(true, 'screen-saver')
      // The app is already an accessory while locked, which showing over full screen apps needs.
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
      win.setBounds(bounds) // creation keeps windows below the menu bar
      // Read here rather than in the page, so that Esc works even if the page does not.
      win.webContents.on('before-input-event', (_event, { type, key }) => {
        if (key === 'Escape') onEscape(type === 'keyDown')
      })
      win.on('blur', () => {
        onEscape(false) // its key-up would go elsewhere
        setTimeout(() => !windows.some((w) => !w.isDestroyed() && w.isFocused()) && focus(), 100)
      })
      win.webContents.on('render-process-gone', onFailed)
      win.webContents.on('did-fail-load', onFailed)
      win.on('unresponsive', onFailed)
      win.once('ready-to-show', () => {
        if (invisible) return
        win.showInactive()
        focus()
      })
      return win
    })
    old.forEach((w) => w.destroy())
  }

  const events = ['display-added', 'display-removed', 'display-metrics-changed'] as const
  events.forEach((e) => screen.on(e as 'display-added', cover))
  cover()

  return {
    windows: () => windows,
    close() {
      closed = true
      events.forEach((e) => screen.off(e as 'display-added', cover))
      windows.forEach((w) => w.destroy())
      windows = []
    }
  }
}
