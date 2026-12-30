import { useState } from 'react'
import { lastDays, summarize, type Bucket, type History as Data } from '../shared/history'

type Summary = ReturnType<typeof summarize>
interface Bar {
  label: string
  name: string
  summary: Summary
}

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  const h = Math.floor(minutes / 60)
  return [h && `${h} h`, (minutes % 60 || !h) && `${minutes % 60} min`].filter(Boolean).join(' ')
}
const sentence = ({ name, summary }: Bar) =>
  summary ? `${name}: ${summary.percent}% of ${duration(summary.seconds)}` : `${name}: no data`

function bars(history: Data, now: Date) {
  const days = lastDays(now).map(({ key, date }) => ({
    label: date.toLocaleDateString([], { weekday: 'short' }),
    name: date.toLocaleDateString([], { weekday: 'long' }),
    summary: summarize(Object.values(history[key] ?? {}))
  }))
  const today = history[lastDays(now)[6]!.key] ?? {}
  const used = Object.keys(today).map(Number)
  const [from, to] = used.length ? [Math.min(...used), Math.max(...used)] : [9, 17]
  const hours = Array.from({ length: Math.max(8, to - from + 1) }, (_, i) => (from + i) % 24).map((hour) => {
    const label = new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: 'numeric' })
    return { label, name: label, summary: summarize([today[hour]].filter((b): b is Bucket => !!b)) }
  })
  return { days, hours, today: summarize(Object.values(today)), week: summarize(Object.values(history).flatMap((d) => Object.values(d))) }
}

export function HistoryCharts({ history }: { history: Data }) {
  const { days, hours } = bars(history, new Date())
  return (
    <div className="charts">
      <Chart title="Today by hour" bars={hours} />
      <Chart title="Last 7 days" bars={days} />
    </div>
  )
}

/** One series, so the title names it and no legend is needed. */
function Chart({ title, bars }: { title: string; bars: Bar[] }) {
  const [active, setActive] = useState<number | null>(null)
  const shown = active === null ? null : bars[active]
  return (
    <figure>
      <figcaption>
        {title}
        <span aria-live="polite">{shown ? sentence(shown) : 'Share of time near your upright posture'}</span>
      </figcaption>
      <div className="plot" onMouseLeave={() => setActive(null)}>
        <span className="grid" style={{ bottom: '100%' }}>
          100%
        </span>
        <span className="grid" style={{ bottom: '50%' }}>
          50%
        </span>
        {bars.map((bar, i) => (
          <button
            key={bar.label}
            className="column"
            aria-label={sentence(bar)}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          >
            {bar.summary && <i style={{ height: `${bar.summary.percent}%` }} />}
          </button>
        ))}
      </div>
      <div className="axis" aria-hidden="true">
        {bars.map((bar) => (
          <span key={bar.label}>{bar.label}</span>
        ))}
      </div>
    </figure>
  )
}

export function HistoryPanel({ history, onClose }: { history: Data; onClose: () => void }) {
  const { days, today, week } = bars(history, new Date())
  return (
    <div className="guide">
      <h1>{today ? `${today.percent}% today` : 'Nothing recorded today'}</h1>
      <p>
        {today
          ? `That is the share of ${duration(today.seconds)} you spent near your upright posture.`
          : 'Sproing records only while it is watching and you are in view.'}
        {week && ` Over the last 7 days it was ${week.percent}%.`}
      </p>
      <p>There is no right number here. Shifting around during the day matters more than a high score.</p>
      <table>
        <thead>
          <tr>
            <th>Day</th>
            <th>Near upright</th>
            <th>Watched</th>
          </tr>
        </thead>
        <tbody>
          {days.toReversed().map(({ name, summary }) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{summary ? `${summary.percent}%` : 'No data'}</td>
              <td>{summary ? duration(summary.seconds) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Only these totals are stored, for 7 days, on this Mac.</p>
      <div className="actions">
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}
