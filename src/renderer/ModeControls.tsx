import { isPaused, togglePause, type Data } from '../shared/ipc'
import { MODES, tomorrow, type Mode } from '../shared/modes'

const update = (data: Partial<Data>) => window.upright.send({ type: 'update', data })

export function ModePicker({ data }: { data: Data }) {
  return (
    <label className="row">
      Mode
      <select value={data.mode} onChange={(e) => update({ mode: e.target.value as Mode })}>
        {Object.entries(MODES).map(([mode, name]) => (
          <option key={mode} value={mode}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

const SNOOZES: [string, () => number][] = [
  ['For 15 minutes', () => Date.now() + 15 * 60_000],
  ['For 1 hour', () => Date.now() + 60 * 60_000],
  ['Until tomorrow', () => tomorrow(new Date())]
]

/** A menu rather than a setting: picking an item acts, then the label returns. */
export function SnoozePicker() {
  return (
    <label className="row">
      Snooze
      <select value="" onChange={(e) => update({ snoozeUntil: SNOOZES[Number(e.target.value)]![1]() })}>
        <option value="" disabled>
          Choose
        </option>
        {SNOOZES.map(([name], i) => (
          <option key={name} value={i}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function PauseButton({ data, primary }: { data: Data; primary?: boolean }) {
  const paused = isPaused(data)
  return (
    <button className={paused || primary ? 'primary' : undefined} onClick={() => update(togglePause(data))}>
      {paused ? 'Resume' : 'Pause'}
    </button>
  )
}

export function ForceToggle({ data: { settings } }: { data: Data }) {
  return (
    <label className="row">
      Force mode
      <input
        type="checkbox"
        checked={settings.force}
        onChange={(e) => update({ settings: { ...settings, force: e.target.checked } })}
      />
    </label>
  )
}
