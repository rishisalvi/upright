import type { State } from './tracker'

export type Trigger = 'slouching' | 'too_close'
export type Reaction = 'off' | 'nudge' | 'notify' | 'lock' | 'escalate'

export interface Settings {
  reactions: Record<Trigger, Reaction>
  /** Force mode: a pop-up in place of notifications, which stays until posture is good again. */
  force: boolean
  /** Continuous bad posture before anything happens. */
  delaySec: number
  /** Least time between two notifications or locks for the same trigger. */
  cooldownSec: number
  /** 0 turns the movement reminder off. */
  reminderMin: number
  sound: boolean
  lowPower: boolean
  /** 1 catches smaller slouches, -1 only bigger ones. */
  sensitivity: -1 | 0 | 1
  /** Locking during games needs its own yes. */
  gameLock: boolean
  /** Electron accelerators; empty for none. */
  hotkeys: { mode: string; pause: string }
  screenHeightCm: number
  /** Bifocal or progressive lenses. */
  multifocal: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  reactions: { slouching: 'notify', too_close: 'notify' },
  force: false,
  delaySec: 10,
  cooldownSec: 120,
  reminderMin: 30,
  sound: false,
  lowPower: false,
  sensitivity: 0,
  gameLock: false,
  hotkeys: { mode: 'Control+Alt+Command+M', pause: 'Control+Alt+Command+P' },
  // A 13-inch MacBook Air.
  screenHeightCm: 19,
  multifocal: false
}

/** Longer silence between frames means sleep or a pause, so nothing before it counts. */
const GAP_MS = 5000

/** How long Escalate waits after its notification before locking. */
const ESCALATE_MS = 30_000

export interface Outcome {
  /** What has lasted long enough to count. */
  nudge: Trigger | null
  /** Set only on the frame that should act. */
  act: 'notify' | 'lock' | null
}

/** Whether the menu bar icon turns orange. It does so at once, because unlike a notification it interrupts nobody. */
export const showsBadPosture = (state: State | undefined, { reactions }: Settings) =>
  (state === 'slouching' || state === 'too_close') && reactions[state] !== 'off'

/** Decides when bad posture has lasted long enough to react. Times are in ms. */
export class Alerter {
  #since: number | null = null
  #last = -Infinity
  #escalating: number | null = null
  #acted: Record<Trigger, number> = { slouching: -Infinity, too_close: -Infinity }

  push(at: number, state: State, settings: Settings): Outcome {
    if (at - this.#last > GAP_MS) this.#recover()
    this.#last = at
    if (state !== 'slouching' && state !== 'too_close') {
      this.#recover()
      return { nudge: null, act: null }
    }
    this.#since ??= at
    const reaction = settings.reactions[state]
    if (at - this.#since < settings.delaySec * 1000 || reaction === 'off') return { nudge: null, act: null }

    if (reaction === 'escalate' && this.#escalating !== null && at - this.#escalating >= ESCALATE_MS) {
      this.#escalating = null
      return { nudge: state, act: 'lock' }
    }
    if (reaction === 'nudge' || at - this.#acted[state] < settings.cooldownSec * 1000) {
      return { nudge: state, act: null }
    }
    this.#acted[state] = at
    if (reaction === 'escalate') this.#escalating = at
    return { nudge: state, act: reaction === 'lock' ? 'lock' : 'notify' }
  }

  /** Call when a lock ends. The cooldown runs from here, so escaping is never followed by another lock. */
  settle(at: number) {
    this.#recover()
    this.#acted = { slouching: at, too_close: at }
  }

  #recover() {
    this.#since = this.#escalating = null
  }
}

/** Being out of view this long counts as having moved. */
const BREAK_MS = 60_000

export class MoveReminder {
  #since: number | null = null
  #seen = -Infinity

  /** True on the frame that should remind. Only time spent in view counts. */
  push(at: number, present: boolean, everyMin: number): boolean {
    if (!present) return false
    if (at - this.#seen >= BREAK_MS) this.#since = at
    this.#seen = at
    this.#since ??= at
    if (everyMin === 0 || at - this.#since < everyMin * 60_000) return false
    this.#since = at
    return true
  }
}
