import { describe, expect, test } from 'vitest'
import { Lock, type Release } from './lock'
import type { State } from './tracker'

type Step = { sec: number; state?: State; good?: boolean; esc?: 'down' | 'up'; frames?: boolean }

/** Plays steps at 10 fps with a tick each time; returns why and when it let go. */
function run(steps: Step[]): { why: Release; sec: number } | null {
  const lock = new Lock(0)
  let at = 0
  for (const { sec, state = 'slouching', good = state === 'good', esc, frames = true } of steps) {
    if (esc) lock.escape(at, esc === 'down')
    for (let i = 0; i < sec * 10; i++) {
      const why = (frames ? lock.frame(at, state, good) : null) ?? lock.tick(at)
      if (why) return { why, sec: at / 1000 }
      at += 100
    }
  }
  return null
}

describe('lock release', () => {
  test('3 s of good posture', () => {
    expect(run([{ sec: 2 }, { sec: 10, state: 'good' }])).toEqual({ why: 'held_good', sec: 5 })
  })
  test('slipping before 3 s starts the count again', () => {
    expect(run([{ sec: 2.9, state: 'good' }, { sec: 0.1 }, { sec: 10, state: 'good' }])).toEqual({ why: 'held_good', sec: 6 })
  })
  test('holding Esc for 3 s', () => {
    expect(run([{ sec: 1 }, { sec: 10, esc: 'down' }])).toEqual({ why: 'escape', sec: 4 })
  })
  test('letting go of Esc early does not release, and the count starts over', () => {
    expect(run([{ sec: 2.5, esc: 'down' }, { sec: 1, esc: 'up' }, { sec: 10, esc: 'down' }])).toEqual({ why: 'escape', sec: 6.5 })
  })
  test('Esc works even when detection has stopped', () => {
    expect(run([{ sec: 1, esc: 'down' }, { sec: 2.5, frames: false }])?.why).toBe('escape')
  })
  test.each(['away', 'low_confidence'] as const)('%s releases at once', (state) => {
    expect(run([{ sec: 1 }, { sec: 1, state }])).toEqual({ why: state, sec: 1 })
  })
  test('2 minutes of bad posture', () => {
    expect(run([{ sec: 300 }])).toEqual({ why: 'timeout', sec: 120 })
  })
  test('a silent detector', () => {
    const out = run([{ sec: 1 }, { sec: 10, frames: false }])
    expect(out?.why).toBe('no_signal')
    expect(out?.sec).toBeCloseTo(3.9)
  })
  test('a clock jump, such as waking from sleep', () => {
    expect(new Lock(0).tick(3_600_000)).toBe('timeout')
  })
  test('otherwise it stays', () => {
    expect(run([{ sec: 119 }])).toBeNull()
  })
})
