import type { Signals } from '../shared/signals'

const percent = (v: number) => `${(v * 100).toFixed(1)}%`
const degrees = (v: number) => `${Math.round(v) || 0}°`
const ratio = (v: number) => v.toFixed(2)

const ROWS = [
  ['earShoulderGap', 'Ear to shoulder gap', ratio],
  ['faceToShoulders', 'Face against shoulders', ratio],
  ['eyeHeight', 'Eye height in frame', percent],
  ['headPitch', 'Head pitch', degrees],
  ['headTurn', 'Head turn', degrees],
  ['shoulderTilt', 'Shoulder tilt', degrees],
  ['faceSize', 'Face size', percent],
  ['irisWidth', 'Iris width', percent]
] as const

export function SignalList({ signals, ms }: { signals: Signals; ms: number }) {
  return (
    <dl>
      {ROWS.map(([key, name, show]) => (
        <div key={key}>
          <dt>{name}</dt>
          <dd data-signal={key}>{signals[key] === null ? 'Not visible' : show(signals[key])}</dd>
        </div>
      ))}
      <div>
        <dt>Analysis time</dt>
        <dd>{Math.round(ms)} ms</dd>
      </div>
    </dl>
  )
}
