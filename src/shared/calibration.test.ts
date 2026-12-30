import { describe, expect, test } from 'vitest'
import recorded from '../../test/portrait-landmarks.json'
import { calibrate, distance, irisDistance, scoreSlouch, type ProfileInput } from './calibration'
import { readSignals, selectPerson, type Landmarks, type Point, type Signals } from './signals'
import { Tracker } from './tracker'

const HEAD = 10 // pose points 0-10 are the head

/** Moves the recorded person: `closer` scales about the frame center, `sink` lowers the head. */
function pose({ closer = 1, sink = 0, jut = 1, jitter = 0, shoulders = true } = {}): Landmarks {
  const nose = recorded.face[1]!
  const whole = (p: Point) => ({
    ...p,
    x: 0.5 + (p.x - 0.5) * closer + jitter,
    y: 0.5 + (p.y - 0.5) * closer + jitter
  })
  const head = (p: Point) =>
    whole({ ...p, x: nose.x + (p.x - nose.x) * jut, y: nose.y + (p.y - nose.y) * jut + sink })
  return {
    ...recorded,
    face: recorded.face.map(head),
    pose: shoulders ? recorded.pose.map((p, i) => (i <= HEAD ? head(p) : whole(p))) : null
  }
}
/** 5 s at 3 fps, with a small repeating wobble. */
const record = (options: Parameters<typeof pose>[0] = {}): Signals[] =>
  Array.from({ length: 15 }, (_, i) =>
    readSignals(pose({ ...options, sink: (options.sink ?? 0) + 0.002 * Math.sin(i * 2), jitter: 0.001 * Math.cos(i) }))
  )

const input: ProfileInput = {
  name: 'Desk',
  cameraId: 'cam',
  distanceCm: 60,
  eyeHeightCm: null,
  screenTopCm: null
}
const SLOUCH = { sink: 0.05, jut: 1.1 }
const LEAN = { closer: 1.5 }
const samples = { good: record(), slouch: record(SLOUCH), lean: record(LEAN) }
const { profile, problems } = calibrate(input, samples)
const score = (o: Parameters<typeof pose>[0]) => scoreSlouch(profile, readSignals(pose(o)))!.score

describe('calibration', () => {
  test('separates good from bad and orders the thresholds', () => {
    expect(problems).toEqual([])
    expect(profile.slouchLeave).toBeLessThan(profile.slouchEnter)
    expect(score({})).toBeLessThan(profile.slouchLeave)
    expect(score(SLOUCH)).toBeGreaterThan(profile.slouchEnter)
    expect(profile.tooCloseCm).toBe(50)
  })

  test('says so when the samples overlap', () => {
    const same = calibrate(input, { good: record(), slouch: record(), lean: record() })
    expect(same.problems).toEqual(['slouch_overlap', 'distance_overlap'])
  })

  test('puts the distance limit between samples when 50 cm does not separate them', () => {
    const far = calibrate({ ...input, distanceCm: 90 }, samples).profile.tooCloseCm
    expect(far).toBeGreaterThan(60)
    expect(far).toBeLessThan(90)
  })

  test('works from face signals alone', () => {
    const face = calibrate(input, {
      good: record({ shoulders: false }),
      slouch: record({ ...SLOUCH, shoulders: false }),
      lean: record({ ...LEAN, shoulders: false })
    })
    expect(face.problems).toEqual([])
    expect(Object.keys(face.profile.features)).not.toContain('earShoulderGap')
  })
})

describe('distance', () => {
  test.each([40, 60, 80])('scales from the calibrated 60 cm to %i cm', (cm) => {
    expect(distance(profile, readSignals(pose({ closer: 60 / cm })))).toBeCloseTo(cm, 0)
  })

  test('without a tape measure uses iris width and is marked as not measured', () => {
    const p = calibrate({ ...input, distanceCm: null }, samples).profile
    expect(p.measured).toBe(false)
    expect(p.distanceCm).toBeCloseTo(irisDistance(readSignals(recorded))!, 0)
  })
})

describe('slouch score', () => {
  test('rolling the chair back or forward is not a slouch', () => {
    expect(score({ closer: 0.7 })).toBeLessThan(profile.slouchLeave)
    expect(score({ closer: 1.3 })).toBeLessThan(profile.slouchLeave)
  })

  test('names what is causing it', () => {
    const { causes } = scoreSlouch(profile, readSignals(pose(SLOUCH)))!
    expect(causes.length).toBeGreaterThan(0)
  })

  test('looking down alone is not a slouch', () => {
    const s = { ...readSignals(recorded), headPitch: 60 }
    expect(scoreSlouch(profile, s)!.score).toBeLessThan(profile.slouchEnter)
  })
})

describe('tracker', () => {
  const nobody = readSignals({ ...recorded, face: null })
  /** Feeds `seconds` of a posture at 3 fps and returns the state after each frame. */
  function player() {
    const tracker = new Tracker(profile)
    let at = 0
    return (signals: Signals, seconds: number) =>
      Array.from({ length: seconds * 3 }, () => tracker.push((at += 333), signals).state)
  }
  const good = readSignals(pose())
  const slouched = readSignals(pose(SLOUCH))
  const close = readSignals(pose(LEAN))

  test('follows a sustained change within the smoothing window', () => {
    const play = player()
    expect(play(good, 3).at(-1)).toBe('good')
    expect(play(slouched, 2).at(-1)).toBe('slouching')
    expect(play(good, 2).at(-1)).toBe('good')
    expect(play(close, 2).at(-1)).toBe('too_close')
  })

  test('ignores a movement shorter than half the window', () => {
    const play = player()
    play(good, 3)
    expect(play(slouched, 2 / 3)).toEqual(['good', 'good'])
    expect(new Set(play(good, 3))).toEqual(new Set(['good']))
  })

  test('checking once a second, one odd frame changes nothing but asks for a closer look', () => {
    const tracker = new Tracker(profile)
    for (let at = 0; at <= 4000; at += 1000) tracker.push(at, good)
    expect(tracker.settled).toBe(true)
    for (const odd of [slouched, close]) {
      expect(tracker.push(5000, odd).state).toBe('good')
      expect(tracker.settled).toBe(false)
      expect(tracker.push(5333, good).state).toBe('good')
      expect(tracker.settled).toBe(true)
    }
  })

  test('a slouch that starts between slow checks is caught within the smoothing window', () => {
    const tracker = new Tracker(profile)
    for (let at = 0; at <= 4000; at += 1000) tracker.push(at, good)
    let at = 5000
    while (tracker.push(at, slouched).state !== 'slouching') at += 333
    expect(at).toBeLessThanOrEqual(6500)
    expect(tracker.settled).toBe(true)

    // Sitting up again is noticed just as fast.
    for (let i = 0; i < 4; i++) tracker.push((at += 1000), slouched)
    const up = (at += 1000)
    expect(tracker.push(at, good).state).toBe('slouching')
    expect(tracker.settled).toBe(false)
    while (tracker.push(at, good).state !== 'good') at += 333
    expect(at - up).toBeLessThanOrEqual(1500)
  })

  test('between the two limits it keeps its current state', () => {
    const between = readSignals(pose({ sink: SLOUCH.sink * 0.5, jut: 1.05 }))
    const s = scoreSlouch(profile, between)!.score
    expect(s).toBeGreaterThan(profile.slouchLeave)
    expect(s).toBeLessThan(profile.slouchEnter)
    const up = player()
    up(good, 3)
    expect(up(between, 4).at(-1)).toBe('good')
    const down = player()
    down(slouched, 3)
    expect(down(between, 4).at(-1)).toBe('slouching')
  })

  test('holds through a dropped frame, then reports away', () => {
    const play = player()
    play(good, 3)
    expect(play(nobody, 1)).toEqual(['good', 'good', 'good'])
    expect(play(nobody, 2).at(-1)).toBe('away')
  })

  test('has low confidence when the usable signals are missing', () => {
    const blind = { ...good, earShoulderGap: null, faceToShoulders: null, shoulderTilt: null, eyeHeight: null }
    expect(player()(blind, 1).at(-1)).toBe('low_confidence')
  })
})

describe('several people', () => {
  const me = pose()
  const other = pose({ closer: 1.6 })
  const person = (l: Landmarks) => ({ points: l.face!, matrix: l.faceMatrix })
  const both = { aspect: me.aspect, faces: [person(other), person(me)], poses: [other.pose!, me.pose!] }

  test('tracks the calibrated person, or the nearest before calibration', () => {
    expect(selectPerson(both, profile.anchor)).toMatchObject({ face: me.face, pose: me.pose })
    expect(selectPerson(both, null).face).toBe(other.face)
  })

  test("never uses a bystander's shoulders", () => {
    const shifted = other.pose!.map((p) => ({ ...p, x: p.x + 0.4 }))
    expect(selectPerson({ ...both, poses: [shifted] }, profile.anchor).pose).toBeNull()
  })
})
