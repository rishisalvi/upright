import { DEFAULT_SETTINGS, type Settings } from './alerts'
import type { Profile } from './calibration'
import type { History } from './history'
import type { Mode } from './modes'
import type { Landmarks, Signals } from './signals'
import type { Reading } from './tracker'

export type CameraProblem = 'denied' | 'missing' | 'busy' | 'disconnected' | 'failed'
export type CameraStatus = 'off' | 'starting' | 'on' | CameraProblem

/** Everything Upright stores. */
export interface Data {
  /** Whether the user wants coaching on. Sleep and screen lock pause it without changing this. */
  on: boolean
  mode: Mode
  /** Coaching and camera are off until this time, in ms since 1970. */
  snoozeUntil: number | null
  profiles: Profile[]
  /** Index into `profiles`, or -1. */
  active: number
  cameraId: string | null
  settings: Settings
}
export const EMPTY: Data = {
  on: false,
  mode: 'work',
  snoozeUntil: null,
  profiles: [],
  active: -1,
  cameraId: null,
  settings: DEFAULT_SETTINGS
}

export interface Camera {
  status: CameraStatus
  /** The camera actually in use. */
  id: string | null
  devices: { id: string; label: string }[]
}

export interface View {
  data: Data
  camera: Camera
  notificationsFailed: boolean
  /** Hotkeys that another app already holds. */
  hotkeysTaken: string[]
  history: History
  /** Null when running from source, where macOS would register bare Electron. */
  launchAtLogin: boolean | null
}

export interface Frame {
  signals: Signals
  reading: Reading | null
  /** Only sent while the live view is open. */
  landmarks: Landmarks | null
  ms: number
}

export interface DetectorConfig {
  on: boolean
  cameraId: string | null
  /** Null while uncalibrated or calibrating. */
  profile: Profile | null
  fps: number
  landmarks: boolean
}

export interface LockView {
  /** 0 to 1: how much of the 3 seconds of good posture is done. */
  held: number
  /** The posture counts as good, though a trigger the user turned off may still apply. */
  good: boolean
  escaping: boolean
  profile: Profile
}

export type ToMain =
  /** Sent once a window is listening, so it gets the current state. */
  | { type: 'ready' }
  | { type: 'update'; data: Partial<Data> }
  /** Changes the seat in use. */
  | { type: 'edit-profile'; change: Partial<Profile> }
  | { type: 'delete-all' }
  | { type: 'calibrating'; value: boolean }
  | { type: 'launch-at-login'; value: boolean }
  | { type: 'open-live' }
  | { type: 'test-notification' }
  /** Opens this app's page in System Settings. */
  | { type: 'notification-settings' }
  | { type: 'close-popover' }
  | { type: 'quit' }
  | { type: 'camera'; camera: Camera }
  | { type: 'frame'; frame: Frame }

export interface FromMain {
  view: View
  frame: Frame | null
  detect: DetectorConfig
  lock: LockView
}

export interface Bridge {
  send(message: ToMain): void
  on<K extends keyof FromMain>(channel: K, listener: (value: FromMain[K]) => void): () => void
}

/** What the one Pause or Resume button does: resuming also ends a snooze. */
export const isPaused = (data: Data) => !data.on || data.snoozeUntil !== null
export const togglePause = (data: Data): Partial<Data> =>
  isPaused(data) ? { on: true, snoozeUntil: null } : { on: false }

/** Seats calibrated on the camera in use, and the one that applies now. */
export function seats({ profiles, active }: Data, cameraId: string | null) {
  const here = profiles.filter((p) => !cameraId || p.cameraId === cameraId)
  const chosen = profiles[active]
  return { here, profile: (chosen && here.includes(chosen) ? chosen : here.at(-1)) ?? null }
}

/** Recalibrating the same seat on the same camera replaces the old profile. */
export function addProfile(data: Data, profile: Profile): Partial<Data> {
  const others = data.profiles.filter(
    (p) => p.name !== profile.name || p.cameraId !== profile.cameraId
  )
  return { profiles: [...others, profile], active: others.length }
}
