import { useEffect, useRef, useState } from 'react'
import type { Profile } from '../shared/calibration'
import type { Frame, LockView } from '../shared/ipc'
import type { Signals } from '../shared/signals'
import { lockText } from '../shared/text'

/** The picture is drawn this many pixels wide, so that it looks like one from an old handheld. */
const GRID = 112
const BLOCKS = 10

export function LockScreen() {
  const [lock, setLock] = useState<LockView | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  useEffect(() => {
    const stop = [window.upright.on('lock', setLock), window.upright.on('frame', setFrame)]
    window.upright.send({ type: 'ready' })
    return () => stop.forEach((off) => off())
  }, [])

  const profile = lock?.profile
  const signals = frame?.signals
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) draw(canvas.current, signals, profile)
  }, [signals, profile])
  const text = lock?.good
    ? 'Good, hold it there'
    : frame?.reading && profile
      ? lockText(frame.reading, profile)
      : 'Sit well to continue'
  return (
    <main className="lock">
      <canvas ref={canvas} className="lcd" width={GRID} height={GRID} aria-hidden="true" />
      <div className="charge" aria-hidden="true">
        {Array.from({ length: BLOCKS }, (_, i) => (
          <i key={i} data-on={(lock?.held ?? 0) * BLOCKS > i} />
        ))}
      </div>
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

function draw(canvas: HTMLCanvasElement, signals: Signals | undefined, profile: Profile | undefined) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.reset()
  if (!profile || !signals || signals.faceSize === null) return
  const { color, outlineColor, backgroundColor } = getComputedStyle(canvas) // set in style.css
  // The outlines run from -500 to 500.
  ctx.setTransform(GRID / 1000, 0, 0, GRID / 1000, GRID / 2, GRID / 2)
  ctx.fillStyle = color
  ctx.fill(new Path2D(outline(live(signals, profile), profile)))
  const goal = new Path2D(outline(target(signals, profile), profile))
  // Edged in the background color, or it would disappear against the figure.
  ctx.strokeStyle = backgroundColor
  ctx.lineWidth = 44
  ctx.stroke(goal)
  ctx.strokeStyle = outlineColor
  ctx.lineWidth = 18
  ctx.setLineDash([36, 27])
  ctx.stroke(goal)
  // Every pixel is on or off, so the edges stay hard.
  const image = ctx.getImageData(0, 0, GRID, GRID)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i]! > 127 ? 255 : 0
  ctx.putImageData(image, 0, 0)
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
