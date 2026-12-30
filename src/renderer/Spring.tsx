import type { Profile } from '../shared/calibration'

// One character per pixel: # ink, o body, w shine, s shade.
const HEAD = [
  '...######...',
  '.##wwoooo##.',
  '.#wwoooooo#.',
  '#wooooooooo#',
  '#oo#oooo#oo#',
  '#oo#oooo#oo#',
  '#oooo##oooo#',
  '.#oooooooo#.',
  '.##########.'
]
const ASLEEP = HEAD.with(4, '#oooooooooo#').with(5, '#o###oo###o#')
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

function sprite(score: number, coils: number, asleep: boolean) {
  const gap = gaps(score, coils)
  const rows = [...(asleep ? ASLEEP : HEAD)]
  for (let i = 0; i < coils; i++) {
    const open = Math.floor((gap * (i + 1)) / coils) - Math.floor((gap * i) / coils)
    rows.push(...space(open), ...COIL)
  }
  return [...rows, ...FEET]
}

function Pixels({ rows, x, y }: { rows: string[]; x: number; y: number }) {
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

/** The mascot alone. Nothing about it scolds: it squashes, stretches and sleeps. */
export function Spring({ score }: { score: number | null }) {
  const tall = height(0, 3)
  const rows = sprite(score ?? 45, 3, score === null)
  return (
    <svg className="spring" viewBox={`0 0 ${WIDTH} ${tall}`} aria-hidden="true">
      <Pixels rows={rows} x={0} y={tall - rows.length} />
    </svg>
  )
}

const COILS = 7
const FLOOR = 73

/** The mascot as a gauge: its head sinks past the mark when you slouch. */
export function SpringGauge({ score, profile }: { score: number | null; profile: Profile | null }) {
  const rows = sprite(score ?? 45, COILS, score === null)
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
        <Pixels rows={rows} x={7.5} y={FLOOR - rows.length} />
        {score !== null && (
          <text className="score" x="13.5" y="7.5" textAnchor="middle">
            {Math.round(score)}
          </text>
        )}
      </svg>
    </div>
  )
}
