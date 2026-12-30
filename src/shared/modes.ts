import type { Reaction, Settings } from './alerts'
import type { Profile } from './calibration'

export type Mode = 'work' | 'game' | 'tv' | 'meeting'
export const MODES: Record<Mode, string> = { work: 'Work', game: 'Game', tv: 'TV', meeting: 'Meeting' }

/** Our choice: long enough to get comfortable. */
const TV_DELAY_SEC = 60

/** The settings that apply in a mode. */
export function rulesFor(mode: Mode, settings: Settings): Settings {
  const cap = (limit: (r: Reaction) => Reaction) => ({
    slouching: limit(settings.reactions.slouching),
    too_close: limit(settings.reactions.too_close)
  })
  switch (mode) {
    case 'work':
      return settings
    case 'game':
      if (settings.gameLock) return { ...settings, force: false }
      return { ...settings, force: false, reactions: cap((r) => (r === 'lock' || r === 'escalate' ? 'notify' : r)) }
    case 'tv':
      return { ...settings, delaySec: Math.max(settings.delaySec, TV_DELAY_SEC) }
    case 'meeting':
      return { ...settings, reactions: cap((r) => (r === 'off' ? 'off' : 'nudge')), force: false, reminderMin: 0 }
  }
}

/** The calibration as the mode and sensitivity bend it. */
export function tune(profile: Profile, mode: Mode, { sensitivity }: Settings): Profile {
  // Calibration put these at 60% and 35% of the way from upright to slouched. One step moves both by 15%.
  const shift = sensitivity * 0.6 * (profile.slouchEnter - profile.slouchLeave)
  const tuned = {
    ...profile,
    slouchEnter: profile.slouchEnter - shift,
    slouchLeave: profile.slouchLeave - shift
  }
  if (mode !== 'tv') return tuned
  // Reclining lowers the eyes and tips the head, so neither counts against you here.
  const { eyeLevel, headPitch, ...features } = profile.features
  return { ...tuned, features }
}

/** The next 6 in the morning. */
export function tomorrow(now: Date): number {
  const next = new Date(now)
  next.setHours(6, 0, 0, 0)
  if (next <= now) next.setDate(next.getDate() + 1)
  return next.getTime()
}
