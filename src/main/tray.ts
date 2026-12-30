import { app, Menu, nativeImage, screen, Tray, type BrowserWindow } from 'electron'
import path from 'node:path'
import { isPaused, togglePause, type Data } from '../shared/ipc'
import { MODES, tomorrow, type Mode } from '../shared/modes'

export type TrayIcon = 'on' | 'off' | 'problem' | 'alert'

// The shapes differ too, so the state never depends on color alone.
const FILES: Record<TrayIcon, string> = {
  on: 'onTemplate',
  off: 'offTemplate',
  problem: 'problemTemplate',
  alert: 'alert'
}
const image = (icon: TrayIcon) =>
  nativeImage.createFromPath(path.join(app.getAppPath(), 'resources/tray', `${FILES[icon]}.png`))

export function createTray(
  createPopover: () => BrowserWindow,
  data: () => Data,
  update: (change: Partial<Data>) => void,
  open: () => void,
  /** Tests leave the menu bar alone. */
  hidden: boolean
) {
  const tray = hidden ? null : new Tray(image('off'))
  const popover = createPopover()
  let shown = ''
  let hiddenAt = 0
  let flash: ReturnType<typeof setTimeout> | undefined

  let quitting = false
  app.on('before-quit', () => (quitting = true))
  // Cmd+W would destroy it and leave the tray icon with nothing to open.
  popover.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    popover.hide()
  })
  popover.on('blur', () => popover.hide())
  popover.on('hide', () => (hiddenAt = Date.now()))

  tray?.on('click', () => {
    // Clicking the icon first blurs an open popover, which has just hidden it.
    if (Date.now() - hiddenAt < 250) return
    const icon = tray!.getBounds()
    const area = screen.getDisplayMatching(icon).workArea
    const { width } = popover.getBounds()
    const x = Math.round(icon.x + icon.width / 2 - width / 2)
    popover.setPosition(
      Math.max(area.x + 8, Math.min(x, area.x + area.width - width - 8)),
      icon.y + icon.height + 4
    )
    popover.show()
  })
  tray?.on('right-click', () =>
    tray!.popUpContextMenu(
      Menu.buildFromTemplate([
        { label: isPaused(data()) ? 'Resume' : 'Pause', click: () => update(togglePause(data())) },
        {
          label: 'Snooze',
          submenu: [
            { label: 'For 15 minutes', click: () => update({ snoozeUntil: Date.now() + 15 * 60_000 }) },
            { label: 'For 1 hour', click: () => update({ snoozeUntil: Date.now() + 60 * 60_000 }) },
            { label: 'Until tomorrow', click: () => update({ snoozeUntil: tomorrow(new Date()) }) }
          ]
        },
        { type: 'separator' },
        ...(Object.keys(MODES) as Mode[]).map((mode) => ({
          label: `${MODES[mode]} mode`,
          type: 'radio' as const,
          checked: data().mode === mode,
          click: () => update({ mode })
        })),
        { type: 'separator' },
        { label: 'Open Sproing', click: open },
        { type: 'separator' },
        { label: 'Quit Sproing', click: () => app.quit() }
      ])
    )
  )

  return {
    popover,
    /** Shows a word beside the icon for a moment, to confirm a hotkey. */
    flash(text: string) {
      clearTimeout(flash)
      tray?.setTitle(` ${text}`)
      flash = setTimeout(() => tray?.setTitle(''), 2000)
    },
    show(icon: TrayIcon, title: string) {
      if (shown === icon + title || tray?.isDestroyed()) return
      shown = icon + title
      tray?.setImage(image(icon))
      tray?.setToolTip(`Sproing: ${title}`)
    }
  }
}
