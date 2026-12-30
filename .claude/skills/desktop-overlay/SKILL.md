---
name: desktop-overlay
description: Reactions, lock screen, release paths, modes, tray and Electron security rules for the posture app. Use when touching notifications, overlay windows, hotkeys, tray, background behavior, permissions or network blocking.
---

# Desktop overlay

## Reactions (set separately for slouching and too close)

- Off: log only
- Nudge: tray icon changes (shape or text too, never color alone)
- Notify: system notification that says what to fix, such as "Sit back about 10 cm"
- Lock: full-screen overlay on every display until 3 s of held good posture
- Escalate: Notify, then Lock if not corrected within 30 s
- Force mode (one switch, off by default): a pop-up replaces notifications and stays until posture is good. It never takes focus or blocks input, closes when the user leaves, detection stops or the camera is off, and is off in Game and Meeting.

## Lock screen

- Live silhouette against target, one instruction, a ring that fills while posture is good.
- `setAlwaysOnTop(true, 'screen-saver')` and, on macOS, `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`.
- Release paths, each with a unit test:
  1. good posture held 3 s
  2. Esc held 3 s
  3. camera fails
  4. user leaves the frame
  5. detection confidence drops
  6. 2 minutes pass
  7. crash or hang of any process: the screen must never stay covered
- The main process owns the timeout and release, so a dead renderer cannot keep the overlay up.
- Never close, pause or type into other apps.

## Modes (tray and hotkey)

- Work: chosen reactions
- Game: Notify at most, queued while the game is full screen. Lock needs a separate opt-in. Recommend borderless windowed. Never inject into games.
- TV: longer delay, reclining allowed, no maximum distance
- Meeting: tray only
- Snooze: 15 min, 1 hour, until tomorrow

## Background

Handle camera in use, unplugged, permission denied, sleep/wake and monitor changes. Launch at login is optional.

## Privacy and security

- No accounts, analytics, uploads or saved frames. Store only settings, calibration numbers and scores, with a delete-all button.
- The app is served from the `app://` scheme. Everything except app/blob/data/devtools is cancelled in `webRequest`, and Chromium host resolution is mapped to nothing. There is no dev server, so there is no exception to these rules. Keep the test that proves it.
- Permission handlers allow camera video only. Set both `setPermissionRequestHandler` and `setPermissionCheckHandler`.
- Show clearly when the camera is on. Pause fully releases it.

## Interface

Calm, sleek, small. Dark and light themes, keyboard navigation, reduced motion. Never signal state by color alone.

## Running from source

- `npm start` opens `dist/dev/Upright.app`, a locally signed copy of Electron. macOS refuses notifications from unsigned apps, and from apps in temp folders.
- Tests run `dist/test/Electron.app`, a background-only copy, with a throwaway `--user-data-dir`. Never test against the real data folder.
- The main process owns state, storage, alerts and tray. A hidden `#detector` window owns the camera and scoring; `#live` and `#popover` only display.
- Lock rules live in `src/shared/lock.ts` and run on a main-process timer. `src/main/watchdog.ts` ends Upright if its main thread freezes while locked.
- Tests must never disturb the user: no visible window, Dock or menu bar icon, notification, dialog or focus change. Launch the app for checks only through `test/launch.ts`.
- Windows disappear one by one while quitting. Timers and messages must check `quitting` before touching them.
- Mode rules are in `src/shared/modes.ts`. Game mode finds full-screen apps from window sizes, which needs no permission.
