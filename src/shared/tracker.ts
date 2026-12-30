import { distance, median, scoreSlouch, type Feature, type Profile } from './calibration'
import type { Signals } from './signals'

export type State = 'good' | 'slouching' | 'too_close' | 'away' | 'low_confidence' | 'paused'

export interface Reading {
  state: State
  score: number | null
  distanceCm: number | null
  causes: Feature[]
}

const WINDOW_MS = 2000
const STEP_MS = 1000 / 3
const LEAVE_CLOSE_CM = 3

/** Turns a stream of frames into a steady state: 2 s smoothing plus separate enter and leave limits. */
export class Tracker {
  #samples: { at: number; score: number | null; distanceCm: number | null; causes: Feature[] }[] = []
  #slouching = false
  #close = false
  #suspicious = false
  #last: Reading = { state: 'away', score: null, distanceCm: null, causes: [] }

  constructor(readonly profile: Profile) {}

  /** Nothing is wrong and the newest frame does not hint otherwise, so checking less often loses nothing. */
  get settled() {
    return !this.#slouching && !this.#close && !this.#suspicious
  }

  push(at: number, signals: Signals): Reading {
    this.#samples = this.#samples.filter((s) => at - s.at < WINDOW_MS)
    if (signals.confidence === 'none') {
      // A dropped frame is not an absence: hold the last reading until the window empties.
      if (this.#samples.length) return this.#last
      this.#slouching = this.#close = this.#suspicious = false
      return (this.#last = { state: 'away', score: null, distanceCm: null, causes: [] })
    }

    const { profile } = this
    const slouch = scoreSlouch(profile, signals)
    const sample = { at, score: slouch?.score ?? null, distanceCm: distance(profile, signals), causes: slouch?.causes ?? [] }
    this.#suspicious =
      (sample.score ?? 0) >= profile.slouchLeave || (sample.distanceCm ?? Infinity) < profile.tooCloseCm
    // After slow checks the last one stands for the frames skipped, so a single odd frame still cannot win the median.
    const before = this.#samples.at(-1)
    if (before) {
      for (let t = before.at + STEP_MS; t + STEP_MS / 2 < at; t += STEP_MS) this.#samples.push({ ...before, at: t })
    }
    this.#samples.push(sample)
    const smooth = (key: 'score' | 'distanceCm') => {
      const values = this.#samples.map((s) => s[key]).filter((v) => v !== null)
      return values.length ? median(values) : null
    }
    const score = smooth('score')
    const distanceCm = smooth('distanceCm')

    this.#slouching =
      score !== null && score >= (this.#slouching ? profile.slouchLeave : profile.slouchEnter)
    this.#close =
      distanceCm !== null && distanceCm < profile.tooCloseCm + (this.#close ? LEAVE_CLOSE_CM : 0)

    const state = this.#close
      ? 'too_close'
      : score === null
        ? 'low_confidence'
        : this.#slouching
          ? 'slouching'
          : 'good'
    return (this.#last = { state, score, distanceCm, causes: this.#steadyCauses() })
  }

  /** Causes present in most of the window, so that advice does not flicker from frame to frame. */
  #steadyCauses(): Feature[] {
    const counts = new Map<Feature, number>()
    for (const { causes } of this.#samples) {
      causes.forEach((c, i) => counts.set(c, (counts.get(c) ?? 0) + (i === 0 ? 1.5 : 1)))
    }
    return [...counts]
      .filter(([, n]) => n > this.#samples.length / 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([c]) => c)
  }
}
