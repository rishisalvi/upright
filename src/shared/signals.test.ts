import { expect, test } from 'vitest'
// Recorded from this app's own detector on NASA's public-domain portrait of Eileen Collins.
import recorded from '../../test/portrait-landmarks.json'
import { readSignals, type Landmarks, type Point } from './signals'

const map = (f: (p: Point) => Point): Landmarks => ({
  ...recorded,
  face: recorded.face.map(f),
  pose: recorded.pose.map(f)
})
const base = readSignals(recorded)

test('reads every signal when face and shoulders are visible', () => {
  expect(base.confidence).toBe('full')
  expect(Object.values(base)).not.toContain(null)
  expect(Math.abs(base.headTurn!)).toBeLessThan(5)
})

test('moving back shrinks the face but leaves the posture ratios alone', () => {
  const back = readSignals(map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) / 2, y: 0.5 + (p.y - 0.5) / 2 })))
  expect(back.faceSize).toBeCloseTo(base.faceSize! / 2)
  expect(back.irisWidth).toBeCloseTo(base.irisWidth! / 2)
  expect(back.earShoulderGap).toBeCloseTo(base.earShoulderGap!)
  expect(back.faceToShoulders).toBeCloseTo(base.faceToShoulders!)
  expect(back.shoulderTilt).toBeCloseTo(base.shoulderTilt!)
})

test('sinking the head toward the shoulders shrinks the gap and lowers the eyes', () => {
  const sunk = readSignals({
    ...recorded,
    face: recorded.face.map((p) => ({ ...p, y: p.y + 0.05 })),
    pose: recorded.pose.map((p, i) => (i <= 10 ? { ...p, y: p.y + 0.05 } : p))
  })
  expect(sunk.earShoulderGap).toBeLessThan(base.earShoulderGap!)
  expect(sunk.eyeHeight).toBeCloseTo(base.eyeHeight! - 0.05)
})

test('the same shape measures the same in a wide frame', () => {
  const wide = readSignals({ ...map((p) => ({ ...p, x: p.x / 2 })), aspect: recorded.aspect * 2 })
  expect(wide.faceSize).toBeCloseTo(base.faceSize!)
  expect(wide.shoulderTilt).toBeCloseTo(base.shoulderTilt!)
})

const rotation = (turn: number, pitch: number) => {
  const m = Array<number>(16).fill(0)
  m[8] = Math.sin(turn) * Math.cos(pitch)
  m[9] = -Math.sin(pitch)
  m[10] = Math.cos(turn) * Math.cos(pitch)
  return m
}

test('head angles come from the transform, and turning does not change face size', () => {
  const turn = Math.PI / 6
  const turned = readSignals({
    ...map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * Math.cos(turn) })),
    faceMatrix: rotation(turn, Math.PI / 18)
  })
  const level = readSignals({ ...recorded, faceMatrix: rotation(0, 0) })
  expect(turned.headTurn).toBeCloseTo(30)
  expect(turned.headPitch).toBeCloseTo(10)
  // The eyes are not quite level, so foreshortening x alone is only nearly exact.
  expect(turned.faceSize! / level.faceSize!).toBeCloseTo(1, 2)
})

test.each([
  ['below the frame', { y: 1.1 }],
  ['a low-visibility guess', { visibility: 0.2 }]
])('falls back to face only when a shoulder is %s', (_name, change) => {
  const s = readSignals({
    ...recorded,
    pose: recorded.pose.map((p, i) => (i === 11 ? { ...p, ...change } : p))
  })
  expect(s.confidence).toBe('face_only')
  expect(s.earShoulderGap).toBeNull()
  expect(s.faceSize).toBeCloseTo(base.faceSize!)
})

test('no face means no readings', () => {
  const s = readSignals({ ...recorded, face: null })
  expect(s.confidence).toBe('none')
  expect(s.earShoulderGap).toBeNull()
})
