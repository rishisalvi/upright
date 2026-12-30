import type { Profile } from '../shared/calibration'

// One character per pixel: # ink, o body, w shine, s shade.
const HEAD = [
  '...######...',
  '.##wwoooo##.',
  '.#wwoooooo#.',
  '#wo#oooo#oo#',
  '#oo#oooo#oo#',
  '#oooooooooo#',
  '#oooo##oooo#',
  '.#oooooooo#.',
  '.##########.'
]
const HAPPY = HEAD.with(6, '#soo#oo#oos#').with(7, '.#ooo##ooo#.')
const ASLEEP = HEAD.with(3, '#wooooooooo#').with(4, '#o###oo###o#')
const COIL = ['#wwooooooss#', '.##########.']
const FEET = ['#wwooooooss#', '############', '.##......##.']
const MAX_GAP = 5
const WIDTH = 12

/** Slouching takes rows out from between the coils, one whole pixel at a time. */
const gaps = (score: number, coils: number) => Math.round((1 - score / 100) * MAX_GAP * coils)
const height = (score: number, coils: number) =>
  HEAD.length + COIL.length * coils + gaps(score, coils) + FEET.length

/** The space between two coils: the far side of the wire crossing over, then the next coil's upper edge. */
const space = (open: number) =>
  Array.from({ length: open }, (_, row) => {
    if (row > 0 && row === open - 1) return COIL[1]!
    const x = Math.round(7 - (5 * row) / Math.max(1, open - 2))
    return `${'.'.repeat(x)}#ss#`.padEnd(WIDTH, '.')
  })

function sprite(head: string[], score: number, coils: number) {
  const gap = gaps(score, coils)
  const rows = [...head]
  for (let i = 0; i < coils; i++) {
    const open = Math.floor((gap * (i + 1)) / coils) - Math.floor((gap * i) / coils)
    rows.push(...space(open), ...COIL)
  }
  return [...rows, ...FEET]
}

export function Pixels({ rows, x, y }: { rows: string[]; x: number; y: number }) {
  const path = (color: string) =>
    rows
      .flatMap((row, r) =>
        [...row.matchAll(new RegExp(`${color}+`, 'g'))].map((m) => `M${x + m.index} ${y + r}h${m[0].length}v1h-${m[0].length}z`)
      )
      .join('')
  return (
    <g className="pixels">
      <path className="ink" d={path('#')} />
      <path className="body" d={path('o')} />
      <path className="shine" d={path('w')} />
      <path className="shade" d={path('s')} />
    </g>
  )
}

interface Props {
  score: number | null
  /** Sitting well earns a smile. Slouching never earns a frown. */
  good: boolean
}
const face = ({ score, good }: Props) => (score === null ? ASLEEP : good ? HAPPY : HEAD)

/** Covers the upper half of both eyes for a moment. */
const Blink = ({ x, y }: { x: number; y: number }) => (
  <path className="blink" d={`M${x + 3} ${y + 3}h1v1h-1zM${x + 8} ${y + 3}h1v1h-1z`} />
)

/** The mascot alone. Nothing about it scolds: it squashes, stretches and sleeps. */
export function Spring(props: Props) {
  const tall = height(0, 3)
  const rows = sprite(face(props), props.score ?? 45, 3)
  return (
    <svg className="spring" viewBox={`0 0 ${WIDTH} ${tall}`} aria-hidden="true">
      <Pixels rows={rows} x={0} y={tall - rows.length} />
      {props.score !== null && <Blink x={0} y={tall - rows.length} />}
    </svg>
  )
}

const COILS = 7
const FLOOR = 73

/** The mascot as a gauge: its head sinks past the mark when you slouch. */
export function SpringGauge({ profile, ...props }: Props & { profile: Profile | null }) {
  const { score } = props
  const rows = sprite(face(props), score ?? 45, COILS)
  const mark = (name: string, at: number) => {
    const y = FLOOR - height(at, COILS)
    return (
      <g className="mark">
        <path d={`M1 ${y}h1v1h-1zM3 ${y}h1v1h-1zM5 ${y}h1v1h-1z`} />
        <text x="0.6" y={y - 0.8}>
          {name}
        </text>
      </g>
    )
  }
  return (
    <div
      className="gauge lcd"
      {...(score === null
        ? { 'aria-hidden': true }
        : {
            role: 'meter',
            'aria-label': 'Slouch score',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(score)
          })}
    >
      <svg viewBox="0 0 20 74">
        {profile && mark('Upright', 0)}
        {profile && mark('Slouch', profile.slouchEnter)}
        <Pixels rows={rows} x={7} y={FLOOR - rows.length} />
        {score !== null && <Blink x={7} y={FLOOR - rows.length} />}
        {score !== null && (
          <text className="score" x="13" y="7.5" textAnchor="middle">
            {Math.round(score)}
          </text>
        )}
      </svg>
    </div>
  )
}
