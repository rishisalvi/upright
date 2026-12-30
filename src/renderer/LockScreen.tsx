import { useEffect, useState } from 'react'
import type { Profile } from '../shared/calibration'
import type { Frame, LockView } from '../shared/ipc'
import type { Signals } from '../shared/signals'
import { lockText } from '../shared/text'

const RADIUS = 430

export function LockScreen() {
  const [lock, setLock] = useState<LockView | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  useEffect(() => {
    const stop = [window.plumb.on('lock', setLock), window.plumb.on('frame', setFrame)]
    window.plumb.send({ type: 'ready' })
    return () => stop.forEach((off) => off())
  }, [])

  const profile = lock?.profile
  const signals = frame?.signals
  const text = lock?.good
    ? 'Good, hold it there'
    : frame?.reading && profile
      ? lockText(frame.reading, profile)
      : 'Sit well to continue'
  return (
    <main className="lock">
      <svg viewBox="-500 -500 1000 1000" aria-hidden="true">
        <clipPath id="inside">
          <circle r={RADIUS - 14} />
        </clipPath>
        <circle className="track" r={RADIUS} />
        <circle
          className="ring"
          r={RADIUS}
          pathLength={1}
          strokeDasharray={`${lock?.held ?? 0} 1`}
          transform="rotate(-90)"
        />
        {profile && signals && signals.faceSize !== null && (
          <g clipPath="url(#inside)">
            <path className="you" d={outline(live(signals, profile), profile)} />
            <path className="target" d={outline(target(signals, profile), profile)} />
          </g>
        )}
      </svg>
      <h1 aria-live="assertive">{text}</h1>
      <p className="legend">
        <span className="swatch you" /> You <span className="swatch target" /> Your upright posture
      </p>
      <p className="exit" role="status">
        {lock?.escaping ? 'Keep holding Esc' : 'To leave now, hold Esc for 3 seconds'}
      </p>
    </main>
  )
}

/** Fractions of frame height, except `x`, a fraction of its width. */
interface Shape {
  x: number
  eyes: number
  face: number
  /** Shoulder width and drop below the eyes, both in face widths. */
  width: number
  drop: number
  tilt: number
}

const TYPICAL = { gap: 0.7, ratio: 0.3 }

function live(s: Signals, { features }: Profile): Shape {
  const width = 1 / (s.faceToShoulders ?? features.faceToShoulders?.good ?? TYPICAL.ratio)
  const gap = s.earShoulderGap ?? features.earShoulderGap?.good ?? TYPICAL.gap
  return { x: s.eyeX!, eyes: s.eyeHeight!, face: s.faceSize!, width, drop: gap * width, tilt: s.shoulderTilt ?? 0 }
}

/** Where calibration found that a signal did not matter, the target simply follows the user. */
function target(s: Signals, profile: Profile): Shape {
  const { features, anchor } = profile
  const you = live(s, profile)
  const width = features.faceToShoulders ? 1 / features.faceToShoulders.good : you.width
  const gap = features.earShoulderGap?.good ?? you.drop / you.width
  return {
    x: anchor.eyeX,
    eyes: anchor.eyeHeight,
    face: anchor.faceSize,
    width,
    drop: gap * width,
    tilt: features.shoulderTilt?.good ?? 0
  }
}

/** Head and shoulders as one outline, mirrored, centered on the calibrated position. */
function outline(s: Shape, { anchor }: Profile): string {
  const k = 150 / anchor.faceSize // the calibrated face is 150 units wide
  const f = s.face * k
  const cx = -(s.x - anchor.eyeX) * (4 / 3) * k
  const cy = -(s.eyes - anchor.eyeHeight) * k - 130
  const half = (s.width * f) / 2 + 0.35 * f // joints sit inside the outline of the arms
  const y = cy + s.drop * f
  // In a mirror your right shoulder is on the right; positive tilt means it is the lower one.
  const lean = -Math.tan((s.tilt * Math.PI) / 180) * half
  const [rx, ry, neck] = [0.85 * f, 1.2 * f, 0.5 * f]
  return [
    `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`,
    `M ${cx - neck} ${cy + 0.97 * f}`,
    `Q ${cx - neck} ${y - 0.35 * f} ${cx - half * 0.7} ${y - 0.2 * f + lean}`,
    `Q ${cx - half} ${y + lean} ${cx - half} ${y + 0.8 * f + lean} V 520`,
    `H ${cx + half} V ${y + 0.8 * f - lean}`,
    `Q ${cx + half} ${y - lean} ${cx + half * 0.7} ${y - 0.2 * f - lean}`,
    `Q ${cx + neck} ${y - 0.35 * f} ${cx + neck} ${cy + 0.97 * f}`
  ].join(' ')
}
