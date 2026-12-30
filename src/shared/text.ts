import type { Trigger } from './alerts'
import { STRONG_CM, type Feature, type Profile } from './calibration'
import type { CameraProblem, CameraStatus, Frame } from './ipc'
import type { Reading } from './tracker'

const PROBLEM: Record<CameraProblem, string> = {
  denied:
    'macOS is blocking the camera. Allow it in System Settings, Privacy & Security, Camera. If you started Upright from a terminal or editor, allow that app. Then restart Upright.',
  missing: 'Upright cannot find the camera. Connect it or choose another. Upright keeps checking.',
  busy: 'Another app is using the camera. Upright keeps checking and starts again when it is free.',
  disconnected: 'The camera was disconnected. Upright starts again when it is back.',
  failed: 'The camera or detection stopped working. Upright is trying again.'
}

const CAUSE: Record<Feature, string> = {
  earShoulderGap: 'your head has dropped toward your shoulders',
  faceToShoulders: 'your head is forward of your shoulders',
  eyeLevel: 'your eyes are lower than usual',
  headPitch: 'your head is tilted differently',
  shoulderTilt: 'your shoulders are uneven'
}

const FIX: Record<Feature, string> = {
  earShoulderGap: 'Lift your head and let your shoulders drop',
  faceToShoulders: 'Bring your head back over your shoulders',
  eyeLevel: 'Sit up a little taller',
  headPitch: 'Level your head',
  shoulderTilt: 'Level your shoulders'
}

const sentence = (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}.`

const sitBack = (reading: Reading, profile: Profile) =>
  `Sit back about ${Math.max(5, Math.round((profile.distanceCm - reading.distanceCm!) / 5) * 5)} cm`

/** What a notification says: what is wrong, then what to do. */
export function alertText(trigger: Trigger, reading: Reading, profile: Profile) {
  return trigger === 'too_close'
    ? { title: 'A bit close to the screen', body: `${sitBack(reading, profile)}.` }
    : { title: 'You have been slouching', body: `${FIX[reading.causes[0] ?? 'eyeLevel']}.` }
}

/** The lock screen's one instruction. */
export function lockText(reading: Reading, profile: Profile) {
  if (reading.state === 'too_close') return sitBack(reading, profile)
  if (reading.state === 'slouching') return FIX[reading.causes[0] ?? 'eyeLevel']
  return 'Sit well to continue'
}

export const moveText = (minutes: number) => ({
  title: 'Time to move',
  body: `You have been sitting for about ${minutes} minutes. Stand up, stretch or change position.`
})

export function describe(
  camera: CameraStatus,
  frame: Frame | null,
  profile: Profile | null,
  snoozeUntil: number | null = null
): { title: string; detail: string } {
  if (camera === 'off' && snoozeUntil) {
    const time = new Date(snoozeUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return { title: 'Snoozed', detail: `Until ${time}. The camera is off.` }
  }
  if (camera === 'off') return { title: 'Paused', detail: 'The camera is off.' }
  if (camera !== 'on' && camera !== 'starting') return { title: 'No camera', detail: PROBLEM[camera] }
  if (!frame) return { title: 'Starting', detail: '' }
  const { signals, reading } = frame
  if (!profile || !reading) {
    return signals.confidence === 'none'
      ? { title: 'No one in view', detail: 'Sit so your face and shoulders are in the picture.' }
      : { title: 'Not calibrated', detail: 'Upright compares you with your own posture, so it needs to see it first.' }
  }
  switch (reading.state) {
    case 'too_close':
      return {
        title: reading.distanceCm! < (profile.strongCm ?? STRONG_CM) ? 'Much too close' : 'Too close',
        detail: `${sitBack(reading, profile)}.`
      }
    case 'slouching':
      return {
        title: 'Slouching',
        detail: reading.causes.length ? sentence(reading.causes.map((c) => CAUSE[c]).join(', and ')) : ''
      }
    case 'good':
      return {
        title: 'Sitting well',
        detail:
          signals.confidence === 'full'
            ? 'Close to the posture you calibrated.'
            : 'Your shoulders are out of view, so this is less certain.'
      }
    case 'away':
      return { title: 'No one in view', detail: 'Upright picks up again when you are back.' }
    default:
      return { title: 'Hard to tell', detail: 'Sit so your face and shoulders are in the picture.' }
  }
}
