import type { Anchor, Signals } from './signals'

const FEATURES = {
  /** `slouch` is the direction this must move when slouching; 0 means learn it. `noise` floors the
   *  spread of a 5 s sample, which is steadier than real use. */
  earShoulderGap: { slouch: -1, noise: 0.015, trust: 1, read: (s: Signals) => s.earShoulderGap },
  faceToShoulders: { slouch: 1, noise: 0.01, trust: 1, read: (s: Signals) => s.faceToShoulders },
  // In face widths from the frame's middle, so that distance mostly cancels out.
  eyeLevel: {
    slouch: -1,
    noise: 0.05,
    trust: 1,
    read: (s: Signals) => (s.eyeHeight === null || !s.faceSize ? null : (s.eyeHeight - 0.5) / s.faceSize)
  },
  headPitch: { slouch: 0, noise: 1.5, trust: 0.5, read: (s: Signals) => s.headPitch },
  shoulderTilt: { slouch: 0, noise: 1.5, trust: 0.5, read: (s: Signals) => s.shoulderTilt }
} as const

export type Feature = keyof typeof FEATURES
const NAMES = Object.keys(FEATURES) as Feature[]

export interface Profile {
  name: string
  cameraId: string
  distanceCm: number
  /** False when the distance came from iris width instead of a tape measure. */
  measured: boolean
  eyeHeightCm: number | null
  screenTopCm: number | null
  anchor: Anchor
  features: Partial<Record<Feature, { good: number; slouch: number; weight: number }>>
  slouchEnter: number
  slouchLeave: number
  tooCloseCm: number
  /** Unset means STRONG_CM. */
  strongCm?: number
}

export type ProfileInput = Pick<Profile, 'name' | 'cameraId' | 'eyeHeightCm' | 'screenTopCm'> & {
  distanceCm: number | null
}
export interface Samples {
  good: Signals[]
  slouch: Signals[]
  lean: Signals[]
}
export type CalibrationProblem = 'slouch_overlap' | 'distance_overlap'

export const WARN_CM = 50
export const STRONG_CM = 40
/** Weight at one full-trust feature that moved 2x its noise. Pitch or tilt alone never reaches it. */
const MIN_WEIGHT = 2
const MAX_SEPARATION = 3
const MIN_SCORE_GAP = 20

const IRIS_CM = 1.17
// shortcut: assumes a typical webcam lens (about 65 degrees wide at 16:9), read the real focal length if a camera API exposes it.
const FOCAL_LENGTH = 1.4

/** `p` from 0 to 1. */
export function quantile(values: number[], p: number): number {
  const sorted = values.toSorted((a, b) => a - b)
  const at = (sorted.length - 1) * p
  const low = sorted[Math.floor(at)]!
  return low + (sorted[Math.ceil(at)]! - low) * (at % 1)
}
export const median = (values: number[]) => quantile(values, 0.5)
const present = (values: (number | null)[]) => values.filter((v) => v !== null)

export function irisDistance(s: Signals): number | null {
  return s.irisWidth ? (IRIS_CM * FOCAL_LENGTH) / s.irisWidth : null
}

export function distance(profile: Pick<Profile, 'distanceCm' | 'anchor'>, s: Signals): number | null {
  return s.faceSize ? (profile.distanceCm * profile.anchor.faceSize) / s.faceSize : null
}

/** 0 is the calibrated posture and 100 the calibrated slouch. Null when there is too little to go on. */
export function scoreSlouch(
  { features, anchor }: Pick<Profile, 'features' | 'anchor'>,
  s: Signals
): { score: number; causes: Feature[] } | null {
  let total = 0
  let sum = 0
  const parts: { name: Feature; part: number }[] = []
  for (const name of NAMES) {
    const f = features[name]
    const value = FEATURES[name].read(s)
    if (!f || value === null) continue
    let weight = f.weight
    // A tilted camera makes eye level drift with distance, so trust it less far from the baseline.
    if (name === 'eyeLevel') {
      weight *= Math.max(0, 1 - Math.abs(Math.log(s.faceSize! / anchor.faceSize)) / 0.4)
    }
    // Capped, so no single signal can call a slouch when the others disagree.
    const change = Math.min(1.25, Math.max(0, (value - f.good) / (f.slouch - f.good)))
    total += weight
    sum += weight * change
    if (change >= 0.4) parts.push({ name, part: weight * change })
  }
  if (total < MIN_WEIGHT) return null
  parts.sort((a, b) => b.part - a.part)
  return { score: Math.min(100, (100 * sum) / total), causes: parts.slice(0, 2).map((p) => p.name) }
}

/** Each sample must contain at least one frame with a face. */
export function calibrate(
  input: ProfileInput,
  { good, slouch, lean }: Samples
): { profile: Profile; problems: CalibrationProblem[] } {
  const middle = (key: 'faceSize' | 'eyeX' | 'eyeHeight') => median(present(good.map((s) => s[key])))
  const anchor = { faceSize: middle('faceSize'), eyeX: middle('eyeX'), eyeHeight: middle('eyeHeight') }
  const distanceCm = input.distanceCm ?? median(present(good.map(irisDistance)))

  const features: Profile['features'] = {}
  for (const name of NAMES) {
    const { read, noise, trust, slouch: direction } = FEATURES[name]
    const g = present(good.map(read))
    const b = present(slouch.map(read))
    if (g.length < good.length / 2 || b.length < slouch.length / 2) continue
    const [gm, bm] = [median(g), median(b)]
    const spread = Math.max(noise, (quantile(g, 0.84) - quantile(g, 0.16)) / 2)
    const separation = Math.abs(bm - gm) / spread
    if (separation < 1 || direction * (bm - gm) < 0) continue
    features[name] = { good: gm, slouch: bm, weight: Math.min(separation, MAX_SEPARATION) * trust }
  }

  const problems: CalibrationProblem[] = []
  const scores = (samples: Signals[]) =>
    present(samples.map((s) => scoreSlouch({ features, anchor }, s)?.score ?? null))
  const [goodScores, slouchScores] = [scores(good), scores(slouch)]
  const comparable = goodScores.length > 0 && slouchScores.length > 0
  const goodHigh = comparable ? quantile(goodScores, 0.9) : 0
  const gap = comparable ? quantile(slouchScores, 0.1) - goodHigh : 0
  if (gap < MIN_SCORE_GAP) problems.push('slouch_overlap')

  const distances = (samples: Signals[]) =>
    present(samples.map((s) => distance({ distanceCm, anchor }, s)))
  const near = quantile(distances(lean), 0.9)
  const far = quantile(distances(good), 0.1)
  if (near > far * 0.92) problems.push('distance_overlap')

  return {
    problems,
    profile: {
      ...input,
      distanceCm,
      measured: input.distanceCm !== null,
      anchor,
      features,
      slouchEnter: goodHigh + gap * 0.6,
      slouchLeave: goodHigh + gap * 0.35,
      tooCloseCm: near < WARN_CM && WARN_CM < far ? WARN_CM : (near + far) / 2
    }
  }
}
