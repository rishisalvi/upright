import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  net,
  Notification,
  powerMonitor,
  protocol,
  screen,
  session,
  shell,
  systemPreferences
} from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { Alerter, MoveReminder, showsBadPosture } from '../shared/alerts'
import { prune, record } from '../shared/history'
import { EMPTY, seats, togglePause, type Camera, type Frame, type FromMain, type ToMain, type View } from '../shared/ipc'
import { Lock, type Release } from '../shared/lock'
import { MODES, rulesFor, tune, type Mode } from '../shared/modes'
import { alertText, describe, moveText } from '../shared/text'
import { isFullScreen } from './full-screen'
import { openOverlay } from './overlay'
import { deleteAll, loadData, loadHistory, saveData, saveHistory, moveIn } from './store'
import { createTray, type TrayIcon } from './tray'
import { startWatchdog } from './watchdog'

const ROOT = path.join(import.meta.dirname, '../renderer')
const ORIGIN = 'app://bundle/'
const ALERT_MS = 8000
const LOCAL = /^(app|blob|data|devtools|file):/

// Tests run on Chromium's fake camera. They must not ask for the real one or interrupt the user.
const TESTING = app.commandLine.hasSwitch('use-fake-device-for-media-stream')
if (TESTING) {
  // Fail in the log instead of in a dialog on the user's screen.
  process.on('uncaughtException', (error) => {
    console.error('UNCAUGHT', error)
    app.exit(1)
  })
}

// No host name resolves, so neither Chromium nor a bundled library can phone home.
// MediaPipe does try: it posts usage metrics to odml.pa.googleapis.com and has no opt-out.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND')

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

function lockDown() {
  const ses = session.defaultSession
  ses.webRequest.onBeforeRequest((details, done) => done({ cancel: !LOCAL.test(details.url) }))

  ses.setPermissionRequestHandler((_wc, permission, done, details) => {
    const types = 'mediaTypes' in details ? details.mediaTypes : undefined
    const cameraOnly = permission === 'media' && types?.length === 1 && types[0] === 'video'
    if (!cameraOnly) return done(false)
    if (process.platform !== 'darwin') return done(true)
    if (TESTING) return done(true)
    systemPreferences.askForMediaAccess('camera').then(done, () => done(false))
  })
  ses.setPermissionCheckHandler(
    (_wc, permission, _origin, details) => permission === 'media' && details.mediaType === 'video'
  )

  ses.protocol.handle('app', (request) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(request.url).pathname))
    if (!file.startsWith(ROOT + path.sep)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => event.preventDefault())
  })
}

function openWindow(page: string, options: Electron.BrowserWindowConstructorOptions) {
  const win = new BrowserWindow({
    title: 'Upright',
    show: false,
    ...options,
    webPreferences: {
      ...options.webPreferences,
      // Test windows are never shown, and hidden pages would otherwise stop drawing.
      ...(TESTING && { backgroundThrottling: false }),
      preload: path.join(import.meta.dirname, '../preload/index.cjs')
    }
  })
  void win.loadURL(`${ORIGIN}index.html#${page}`)
  return win
}

function start() {
  let data = loadData()
  let history = prune(loadHistory(), new Date())
  let lastFrameAt = 0
  /** Windows go one by one while quitting, so nothing may touch them from then on. */
  let quitting = false
  let hotkeys = ''
  let hotkeysTaken: string[] = []
  /** Held back while a game is full screen. */
  const queue = new Map<'alert' | 'move', { title: string; body: string }>()
  let camera: Camera = { status: 'off', id: null, devices: [] }
  let frame: Frame | null = null
  let calibrating = false
  let asleep = false
  let screenLocked = false
  let notificationsFailed = false
  let live: BrowserWindow | null = null
  let alert: Notification | null = null
  let popup: BrowserWindow | null = null
  let lock: { rules: Lock; overlay: ReturnType<typeof openOverlay>; stop: () => void } | null = null
  const alerter = new Alerter()
  const reminder = new MoveReminder()

  const detector = openWindow('detector', { webPreferences: { backgroundThrottling: false } })
  const tray = createTray(
    () => openWindow('popover', {
      width: 340,
      height: 450,
      frame: false,
      resizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true
    }),
    () => data,
    update,
    openLive,
    TESTING
  )

  // It gets no frames while hidden, so what it last showed is old.
  tray.popover.on('show', () => send(tray.popover, 'frame', frame))

  const watching = () => data.on && data.snoozeUntil === null && !asleep && !screenLocked
  const rules = () => rulesFor(data.mode, data.settings)
  const currentProfile = () => {
    const { profile } = seats(data, camera.id)
    return profile && tune(profile, data.mode, data.settings)
  }
  const send = <K extends keyof FromMain>(win: BrowserWindow | null, channel: K, value: FromMain[K]) => {
    // A closing window loses its contents before it counts as destroyed itself.
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, value)
  }

  function refreshTray() {
    const { status } = camera
    const bad = !calibrating && showsBadPosture(frame?.reading?.state, rules())
    const icon: TrayIcon =
      status === 'off' ? 'off' : status !== 'on' && status !== 'starting' ? 'problem' : bad ? 'alert' : 'on'
    tray.show(icon, describe(status, frame, currentProfile(), data.snoozeUntil).title)
  }

  const now = () => performance.now()

  function lockScreen() {
    if (lock) return
    clearAlert()
    tray.popover.hide()
    app.setActivationPolicy('accessory')
    const rules = new Lock(now())
    const stopWatchdog = startWatchdog()
    // Its own timer, so letting go never depends on the detector or the overlay.
    const timer = setInterval(() => releaseIf(rules.tick(now())), 100)
    const overlay = openOverlay({
      openWindow,
      onEscape: (down) => {
        rules.escape(now(), down)
        sendLock()
      },
      onFailed: () => releaseIf('overlay_failed'),
      invisible: TESTING
    })
    lock = {
      rules,
      overlay,
      stop: () => {
        clearInterval(timer)
        stopWatchdog()
      }
    }
    publish()
  }

  function releaseIf(why: Release | null) {
    if (!lock || !why) return
    const { overlay, stop } = lock
    lock = null
    overlay.close() // first, so nothing below can keep the screen covered
    stop()
    console.log('Unlocked:', why)
    alerter.settle(Date.now())
    if (!TESTING) {
      if (live) app.setActivationPolicy('regular')
      else app.hide() // hands focus back to the app that had it
    }
    if (why !== 'quit') publish()
  }

  function sendLock() {
    const profile = currentProfile()
    if (!lock || !profile) return
    const view = { ...lock.rules.view(now()), profile }
    for (const win of lock.overlay.windows()) {
      send(win, 'lock', view)
      send(win, 'frame', frame)
    }
  }

  /** Brings every window, the detector and the tray in line with the current state. */
  function publish() {
    const mayLock = Object.values(rules().reactions).some((r) => r === 'lock' || r === 'escalate')
    if (!watching() || calibrating || !mayLock) releaseIf('paused')
    if (!watching() || calibrating || !rules().force) closePopup()
    const view: View = {
      data,
      camera,
      notificationsFailed,
      hotkeysTaken,
      history,
      launchAtLogin: app.isPackaged ? app.getLoginItemSettings().openAtLogin : null
    }
    send(live, 'view', view)
    send(tray.popover, 'view', view)
    send(popup, 'view', view)
    send(detector, 'detect', {
      on: watching(),
      cameraId: data.cameraId,
      profile: calibrating ? null : currentProfile(),
      fps: lock ? 10 : data.settings.lowPower ? 1 : 3,
      landmarks: live !== null
    })
    refreshTray()
  }

  function update(change: Partial<typeof data>) {
    data = { ...data, ...change }
    saveData(data)
    registerHotkeys()
    publish()
  }

  function registerHotkeys() {
    const { mode, pause } = data.settings.hotkeys
    if (TESTING || hotkeys === mode + pause) return
    hotkeys = mode + pause
    globalShortcut.unregisterAll()
    const actions: [string, () => void][] = [
      [mode, () => {
        const all = Object.keys(MODES) as Mode[]
        const next = all[(all.indexOf(data.mode) + 1) % all.length]!
        update({ mode: next })
        tray.flash(MODES[next])
      }],
      [pause, () => {
        update(togglePause(data))
        tray.flash(data.on ? 'Resumed' : 'Paused')
      }]
    ]
    hotkeysTaken = actions
      .filter(([keys, action]) => {
        try {
          return keys && !globalShortcut.register(keys, action)
        } catch {
          return true // not a valid combination
        }
      })
      .map(([keys]) => keys)
  }

  const inFullScreenGame = async () =>
    data.mode === 'game' &&
    (TESTING ? (globalThis as { fullScreen?: boolean }).fullScreen === true : await isFullScreen())

  function deliver(kind: 'alert' | 'move', text: { title: string; body: string }) {
    const show = () => {
      const notification = notify(text)
      if (kind !== 'alert') return
      alert?.close()
      alert = notification
    }
    if (data.mode !== 'game') return show()
    void inFullScreenGame().then((full) => (quitting ? undefined : full ? queue.set(kind, text) : show()))
  }

  // Slow housekeeping: ending a snooze, delivering what a game held back, saving history.
  setInterval(async () => {
    if (quitting) return
    // No news of your posture, so nothing would ever close it.
    if (popup && Date.now() - lastFrameAt > 3000) closePopup()
    if (data.snoozeUntil !== null && Date.now() >= data.snoozeUntil) update({ snoozeUntil: null })
    if (queue.size && !(await inFullScreenGame()) && !quitting) {
      const waiting = [...queue]
      queue.clear()
      for (const [kind, text] of waiting) deliver(kind, text)
    }
  }, 5000)
  setInterval(() => {
    if (quitting || lastFrameAt < Date.now() - 60_000) return
    history = prune(history, new Date())
    saveHistory(history)
  }, 60_000)

  function notify({ title, body }: { title: string; body: string }) {
    const notification = new Notification({ title, body, silent: !data.settings.sound })
    notification.on('click', openLive)
    notification.on('failed', (_event, error) => {
      console.error('Notification failed:', error)
      notificationsFailed = true
      publish()
    })
    notification.on('show', () => {
      if (!notificationsFailed) return
      notificationsFailed = false
      publish()
    })
    notification.show()
    return notification
  }

  /** Stays above other windows but never takes focus or blocks them. */
  function showPopup() {
    if (popup) return
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const [width, height] = [480, 250]
    const win = openWindow('popup', {
      width,
      height,
      x: Math.round(workArea.x + (workArea.width - width) / 2),
      y: Math.round(workArea.y + (workArea.height - height) / 3),
      frame: false,
      resizable: false,
      minimizable: false,
      closable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true
    })
    popup = win
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    win.webContents.on('render-process-gone', closePopup)
    win.once('ready-to-show', () => TESTING || win.showInactive())
  }

  function closePopup() {
    popup?.destroy()
    popup = null
  }

  function clearAlert() {
    closePopup()
    queue.delete('alert')
    // Left up for a while: sitting up straight away should not snatch it from under your eyes.
    const old = alert
    alert = null
    if (old) setTimeout(() => old.close(), ALERT_MS)
  }

  function onFrame(next: Frame) {
    if (!watching()) return // sent before the detector heard about the pause
    frame = next
    const profile = currentProfile()
    const settings = rules()
    const { reading } = frame
    const at = Date.now()
    // A longer gap was a pause, not time spent sitting.
    if (reading) record(history, new Date(), reading.state, Math.min(5000, at - lastFrameAt) / 1000)
    lastFrameAt = at
    if (reading && profile) {
      if (lock) {
        const { state } = reading
        const ignored = (state === 'slouching' || state === 'too_close') && settings.reactions[state] === 'off'
        releaseIf(lock.rules.frame(now(), state, state === 'good' || ignored))
        sendLock()
      } else {
        const out = alerter.push(at, reading.state, settings)
        if (!out.nudge) clearAlert()
        else if (settings.force) showPopup()
        if (out.act === 'notify' && !settings.force) deliver('alert', alertText(out.nudge!, reading, profile))
        if (out.act === 'lock') lockScreen()
      }
    } else clearAlert()

    const { reminderMin } = settings
    if (reminder.push(at, frame.signals.confidence !== 'none', reminderMin) && !calibrating && !lock) {
      deliver('move', moveText(reminderMin))
    }
    send(live, 'frame', frame)
    send(popup, 'frame', frame)
    if (tray.popover.isVisible()) send(tray.popover, 'frame', frame)
    refreshTray()
  }

  function openLive() {
    if (live) {
      live.show()
      return
    }
    // Only in the Dock and app switcher while this window is open.
    if (!TESTING) app.setActivationPolicy('regular')
    live = openWindow('live', {
      width: 1180,
      height: 640,
      minWidth: 860,
      minHeight: 600,
      titleBarStyle: 'hiddenInset'
    })
    live.once('ready-to-show', () => {
      if (TESTING) return
      live?.show()
      app.focus({ steal: true })
    })
    live.on('closed', () => {
      live = null
      if (quitting) return
      calibrating = false
      app.setActivationPolicy('accessory')
      publish()
    })
    publish()
  }

  function onMessage(message: ToMain) {
    switch (message.type) {
      case 'ready':
        sendLock()
        send(popup, 'frame', frame)
        return publish()
      case 'update':
        return update(message.data)
      case 'edit-profile': {
        const { profile } = seats(data, camera.id)
        return update({ profiles: data.profiles.map((p) => (p === profile ? { ...p, ...message.change } : p)) })
      }
      case 'delete-all':
        deleteAll()
        data = EMPTY
        history = {}
        registerHotkeys()
        return publish()
      case 'calibrating':
        calibrating = message.value
        return publish()
      case 'launch-at-login':
        if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: message.value })
        return publish()
      case 'open-live':
        tray.popover.hide()
        return openLive()
      case 'test-notification':
        notify({ title: 'Notifications work', body: 'This is how Upright will tell you to sit up.' })
        return
      case 'notification-settings':
        if (TESTING) return
        void shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=com.upright.app')
        return
      case 'close-popover':
        return tray.popover.hide()
      case 'quit':
        return app.quit()
      case 'camera':
        camera = message.camera
        if (camera.status !== 'on') {
          releaseIf('camera')
          frame = null
          clearAlert()
          send(live, 'frame', null)
          send(tray.popover, 'frame', null)
        }
        return publish()
      case 'frame':
        return onFrame(message.frame)
    }
  }
  ipcMain.on('message', (event, message: ToMain) => {
    if (!quitting && event.senderFrame?.url.startsWith(ORIGIN)) onMessage(message)
  })

  // Detection must come back by itself: nobody is looking at a hidden window.
  detector.webContents.on('render-process-gone', (_event, { reason }) => {
    if (quitting) return
    console.error('Detector stopped:', reason)
    onMessage({ type: 'camera', camera: { ...camera, status: 'failed' } })
    setTimeout(() => {
      if (!quitting && !detector.isDestroyed()) detector.webContents.reload()
    }, 2000)
  })
  detector.on('unresponsive', () => detector.webContents.forcefullyCrashRenderer())

  powerMonitor.on('suspend', () => ((asleep = true), quitting || publish()))
  powerMonitor.on('resume', () => ((asleep = false), quitting || publish()))
  powerMonitor.on('lock-screen', () => ((screenLocked = true), quitting || publish()))
  powerMonitor.on('unlock-screen', () => ((screenLocked = false), quitting || publish()))

  // Overlays cannot be closed, which would otherwise cancel quitting.
  app.on('before-quit', () => {
    releaseIf('quit')
    closePopup()
    quitting = true
    if (lastFrameAt) saveHistory(history)
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
  app.on('second-instance', openLive)
  app.on('activate', openLive)
  registerHotkeys()
  if (data.profiles.length === 0) openLive()
}

if (app.requestSingleInstanceLock()) {
  moveIn()
  app.setActivationPolicy('accessory')
  // Closing the live view leaves Upright running in the menu bar.
  app.on('window-all-closed', () => {})
  void app.whenReady().then(() => {
    lockDown()
    start()
  })
} else {
  app.quit()
}
