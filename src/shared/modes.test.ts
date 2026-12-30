import { describe, expect, test } from 'vitest'
import { DEFAULT_SETTINGS, type Reaction, type Settings } from './alerts'
import type { Profile } from './calibration'
import { distanceAdvice, screenAdvice } from './desk'
import { coversDisplay } from './full-screen'
import { lastDays, prune, record, summarize, type History } from './history'
import { rulesFor, tomorrow, tune } from './modes'

const using = (r: Reaction, more: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  reactions: { slouching: r, too_close: 'off' },
  ...more
})

describe('modes', () => {
  test('work uses the chosen settings', () => {
    expect(rulesFor('work', using('lock'))).toEqual(using('lock'))
  })
  test.each(['lock', 'escalate'] as const)('game turns %s into notify, unless locking was allowed', (r) => {
    expect(rulesFor('game', using(r)).reactions.slouching).toBe('notify')
    expect(rulesFor('game', using(r, { gameLock: true })).reactions.slouching).toBe(r)
  })
  test('meeting only changes the tray, keeps off as off, and sends no reminders', () => {
    const rules = rulesFor('meeting', using('lock'))
    expect(rules.reactions).toEqual({ slouching: 'nudge', too_close: 'off' })
    expect(rules.reminderMin).toBe(0)
  })
  test('force mode stays out of games and meetings', () => {
    const force = (['work', 'tv', 'game', 'meeting'] as const).map((m) => rulesFor(m, using('lock', { force: true, gameLock: true })).force)
    expect(force).toEqual([true, true, false, false])
  })
  test('TV waits longer, but never shortens a longer wait', () => {
    expect(rulesFor('tv', using('notify')).delaySec).toBe(60)
    expect(rulesFor('tv', using('notify', { delaySec: 90 })).delaySec).toBe(90)
  })

  const profile = {
    features: {
      earShoulderGap: { good: 0.64, slouch: 0.54, weight: 3 },
      eyeLevel: { good: 2.6, slouch: 1.8, weight: 3 },
      headPitch: { good: 16, slouch: 13, weight: 0.8 }
    },
    slouchEnter: 60,
    slouchLeave: 35
  } as unknown as Profile
  test('TV allows reclining', () => {
    expect(Object.keys(tune(profile, 'tv', DEFAULT_SETTINGS).features)).toEqual(['earShoulderGap'])
    expect(tune(profile, 'work', DEFAULT_SETTINGS)).toEqual(profile)
  })
  test('sensitivity moves both limits together', () => {
    const limits = (sensitivity: Settings['sensitivity']) => {
      const t = tune(profile, 'work', { ...DEFAULT_SETTINGS, sensitivity })
      return [t.slouchEnter, t.slouchLeave]
    }
    expect(limits(1)).toEqual([45, 20])
    expect(limits(-1)).toEqual([75, 50])
  })
  test('tomorrow is the next 6 in the morning', () => {
    expect(tomorrow(new Date(2026, 11, 31, 22, 15))).toBe(new Date(2027, 0, 1, 6).getTime())
    expect(tomorrow(new Date(2026, 5, 1, 1))).toBe(new Date(2026, 5, 1, 6).getTime())
  })
})

describe('screen height', () => {
  const desk = { distanceCm: 60, eyeHeightCm: 45, screenTopCm: 20, screenHeightCm: 19 }

  test('matches the published geometry at 60 cm', () => {
    const { least, most } = screenAdvice({ ...desk, screenHeightCm: 0 })
    expect(least).toBeCloseTo(16.1, 1)
    expect(most).toBeCloseTo(21.8, 1)
  })
  test('a laptop flat on the desk should come up', () => {
    expect(screenAdvice(desk).raiseCm).toBe(13) // 25 below the eyes, at most 12.3 wanted
  })
  test('a screen above the eyes should come down', () => {
    expect(screenAdvice({ ...desk, screenTopCm: 50 }).raiseCm).toBe(-12)
  })
  test('nothing to do inside the range', () => {
    expect(screenAdvice({ ...desk, screenTopCm: 36 }).raiseCm).toBe(0)
  })
  test('a tall screen never goes above eye level', () => {
    const tall = screenAdvice({ ...desk, screenHeightCm: 60 })
    expect([tall.least, tall.most]).toEqual([0, 0])
  })
  test('distance advice only outside 50 to 100 cm', () => {
    expect([42, 50, 75, 100, 110].map(distanceAdvice)).toEqual([8, 0, 0, 0, -10])
  })
})

describe('history', () => {
  const now = new Date(2026, 11, 29, 14, 30)
  test('adds up time by hour and ignores time without a posture', () => {
    const h: History = {}
    record(h, now, 'good', 90)
    record(h, now, 'slouching', 30)
    record(h, now, 'away', 500)
    record(h, now, 'low_confidence', 500)
    expect(h).toEqual({ '2026-12-29': { 14: [90, 30, 0] } })
    expect(summarize(Object.values(h['2026-12-29']!))).toEqual({ percent: 75, seconds: 120 })
  })
  test('under a minute is no data, not 0%', () => {
    expect(summarize([[0, 30, 0]])).toBeNull()
    expect(summarize([])).toBeNull()
  })
  test('keeps the last 7 days across a month end', () => {
    const days = lastDays(new Date(2027, 0, 2)).map((d) => d.key)
    expect(days).toHaveLength(7)
    expect([days[0], days[6]]).toEqual(['2026-12-27', '2027-01-02'])
    expect(Object.keys(prune({ '2026-12-26': {}, '2026-12-27': {}, '2027-01-02': {} }, new Date(2027, 0, 2)))).toEqual([
      '2026-12-27',
      '2027-01-02'
    ])
  })
})

describe('full screen', () => {
  const display = { x: 0, y: 0, width: 1470, height: 956 }
  const bar = { front: false, menuBar: true, x: 0, y: 0, width: 1470, height: 37 }
  const app = (y: number, height: number, front = true) => ({ front, menuBar: false, x: 0, y, width: 1470, height })

  test('an ordinary maximized window is not', () => {
    // Recorded from a real desktop: menu bar showing, window above the Dock.
    expect(coversDisplay([bar, app(38, 856)], [display])).toBe(false)
    expect(coversDisplay([bar, app(37, 919)], [display])).toBe(false) // Dock hidden
  })
  test('edge to edge is, and so is below the notch without a menu bar', () => {
    expect(coversDisplay([bar, app(0, 956)], [display])).toBe(true)
    expect(coversDisplay([app(37, 919)], [display])).toBe(true)
  })
  test('only the front app counts, on any display', () => {
    expect(coversDisplay([app(0, 956, false)], [display])).toBe(false)
    const second = { x: 1470, y: 0, width: 1920, height: 1080 }
    expect(coversDisplay([bar, { ...second, front: true, menuBar: false }], [display, second])).toBe(true)
  })
})
