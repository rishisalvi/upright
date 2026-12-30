import type { State } from './tracker'

export const HOLD_MS = 3000
export const ESCAPE_MS = 3000
export const MAX_MS = 120_000
/** No word from the detector for this long means it hung, so nobody could earn a release. */
const SILENCE_MS = 3000

export type Release =
  | 'held_good'
  | 'escape'
  | 'away'
  | 'low_confidence'
  | 'timeout'
  | 'no_signal'
  /** Decided by the main process: camera trouble, a pause, a dead overlay, or quitting. */
  | 'camera'
  | 'paused'
  | 'overlay_failed'
  | 'quit'

/** Decides when a lock screen must go. Times are in ms from a clock that never runs backwards. */
export class Lock {
  #start: number
  #lastFrame: number
  #goodSince: number | null = null
  #escapeSince: number | null = null

  constructor(at: number) {
    this.#start = this.#lastFrame = at
  }

  /** `good`: whether this posture counts toward the 3 seconds. */
  frame(at: number, state: State, good: boolean): Release | null {
    this.#lastFrame = at
    if (state === 'away' || state === 'low_confidence') return state
    this.#goodSince = good ? (this.#goodSince ?? at) : null
    return this.#goodSince !== null && at - this.#goodSince >= HOLD_MS ? 'held_good' : this.tick(at)
  }

  escape(at: number, down: boolean) {
    this.#escapeSince = down ? (this.#escapeSince ?? at) : null
  }

  /** Must run on its own timer, so that release never depends on frames arriving. */
  tick(at: number): Release | null {
    if (this.#escapeSince !== null && at - this.#escapeSince >= ESCAPE_MS) return 'escape'
    if (at - this.#start >= MAX_MS) return 'timeout'
    if (at - this.#lastFrame >= SILENCE_MS) return 'no_signal'
    return null
  }

  view(at: number) {
    return {
      held: this.#goodSince === null ? 0 : Math.min(1, (at - this.#goodSince) / HOLD_MS),
      good: this.#goodSince !== null,
      escaping: this.#escapeSince !== null
    }
  }
}
