import { describe, expect, test } from 'vitest'
import { Alerter, DEFAULT_SETTINGS, MoveReminder, showsBadPosture, type Settings } from './alerts'
import type { State } from './tracker'

/** Plays states at 3 fps and returns the seconds at which it notified. */
function run(steps: [State, number][], settings: Partial<Settings> = {}) {
  const alerter = new Alerter()
  const notified: number[] = []
  const locked: number[] = []
  let at = 0
  let nudge = null
  for (const [state, seconds] of steps) {
    for (let i = 0; i < seconds * 3; i++, at += 1000 / 3) {
      const out = alerter.push(at, state, { ...DEFAULT_SETTINGS, ...settings })
      nudge = out.nudge
      if (out.act === 'notify') notified.push(Math.round(at / 1000))
      if (out.act === 'lock') locked.push(Math.round(at / 1000))
    }
  }
  return { notified, nudge, ...(locked.length && { locked }) }
}

describe('alerts', () => {
  test('notify after 10 s of continuous bad posture, not before', () => {
    expect(run([['slouching', 9]])).toEqual({ notified: [], nudge: null })
    expect(run([['slouching', 12]])).toEqual({ notified: [10], nudge: 'slouching' })
  })

  test('recovering starts the wait again and clears the tray', () => {
    expect(run([['slouching', 8], ['good', 1], ['slouching', 8]]).notified).toEqual([])
    expect(run([['slouching', 12], ['good', 1]]).nudge).toBeNull()
  })

  test('sliding from a slouch into too close does not restart the wait', () => {
    expect(run([['slouching', 6], ['too_close', 6]])).toEqual({ notified: [10], nudge: 'too_close' })
  })

  test('repeats only after the cooldown, even across a recovery', () => {
    expect(run([['slouching', 150]]).notified).toEqual([10, 130])
    expect(run([['slouching', 12], ['good', 5], ['slouching', 60]]).notified).toEqual([10])
  })

  test.each(['away', 'low_confidence', 'paused'] as const)('never alerts while %s', (state) => {
    expect(run([['slouching', 8], [state, 60]])).toEqual({ notified: [], nudge: null })
  })

  test('nudge changes the tray without notifying, off does neither', () => {
    const only = (slouching: 'nudge' | 'off') => ({ reactions: { slouching, too_close: 'notify' as const } })
    expect(run([['slouching', 12]], only('nudge'))).toEqual({ notified: [], nudge: 'slouching' })
    expect(run([['slouching', 12]], only('off'))).toEqual({ notified: [], nudge: null })
  })

  const reacting = (reaction: 'lock' | 'escalate') => ({ reactions: { slouching: reaction, too_close: 'notify' as const } })

  test('lock acts once after the delay, without a notification', () => {
    expect(run([['slouching', 60]], reacting('lock'))).toMatchObject({ notified: [], locked: [10] })
  })

  test('escalate notifies, then locks 30 s later only if not corrected', () => {
    expect(run([['slouching', 60]], reacting('escalate'))).toMatchObject({ notified: [10], locked: [40] })
    const corrected = run([['slouching', 35], ['good', 1], ['slouching', 40]], reacting('escalate'))
    expect(corrected).toEqual({ notified: [10], nudge: 'slouching' })
  })

  test('after a lock ends, even by escaping, the next waits out the cooldown', () => {
    const alerter = new Alerter()
    const settings = { ...DEFAULT_SETTINGS, ...reacting('lock') }
    const locks: number[] = []
    for (let sec = 0; sec < 300; sec++) {
      if (alerter.push(sec * 1000, 'slouching', settings).act === 'lock') locks.push(sec)
      if (sec === 100) alerter.settle(sec * 1000)
    }
    expect(locks).toEqual([10, 220])
  })

  test('time asleep does not count as slouching', () => {
    const alerter = new Alerter()
    alerter.push(0, 'slouching', DEFAULT_SETTINGS)
    expect(alerter.push(3_600_000, 'slouching', DEFAULT_SETTINGS).act).toBeNull()
  })
})

describe('movement reminder', () => {
  /** One frame per second; returns the minutes at which it reminded. */
  function sit(steps: [boolean, number][], every = 30) {
    const reminder = new MoveReminder()
    const out: number[] = []
    let sec = 0
    for (const [present, minutes] of steps) {
      for (let i = 0; i < minutes * 60; i++, sec++) {
        if (reminder.push(sec * 1000, present, every)) out.push(sec / 60)
      }
    }
    return out
  }

  test('comes every 30 minutes of sitting', () => {
    expect(sit([[true, 65]])).toEqual([30, 60])
  })
  test('starts over after a minute away, but not after a moment out of view', () => {
    expect(sit([[true, 20], [false, 2], [true, 20]])).toEqual([])
    expect(sit([[true, 20], [false, 0.5], [true, 15]])).toEqual([30])
  })
  test('can be turned off', () => {
    expect(sit([[true, 65]], 0)).toEqual([])
  })
})

test('the icon turns orange for bad posture unless that trigger is off', () => {
  const orange = (state: State | undefined, slouching: 'off' | 'nudge' = 'nudge') =>
    showsBadPosture(state, { ...DEFAULT_SETTINGS, reactions: { slouching, too_close: 'notify' } })
  expect([orange('slouching'), orange('too_close')]).toEqual([true, true])
  expect([orange('good'), orange('away'), orange('low_confidence'), orange(undefined)]).toEqual([false, false, false, false])
  expect(orange('slouching', 'off')).toBe(false)
})
