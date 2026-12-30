import { useState, type KeyboardEvent } from 'react'
import type { Reaction, Settings as Values, Trigger } from '../shared/alerts'
import { STRONG_CM, type Profile } from '../shared/calibration'
import type { View } from '../shared/ipc'
import { Field } from './Desk'
import { ForceToggle } from './ModeControls'
import { NotificationsBlocked } from './parts'

const REACTIONS: [Reaction, string][] = [
  ['off', 'Do nothing'],
  ['nudge', 'Change the icon'],
  ['notify', 'Notify me'],
  ['escalate', 'Notify, then lock after 30 s'],
  ['lock', 'Lock the screen']
]
const TRIGGERS: [Trigger, string][] = [
  ['slouching', 'When I slouch'],
  ['too_close', 'When I am too close']
]

export function Settings({ view, profile, onClose }: { view: View; profile: Profile | null; onClose: () => void }) {
  const { settings } = view.data
  const set = (change: Partial<Values>) =>
    window.upright.send({ type: 'update', data: { settings: { ...settings, ...change } } })

  const choice = <K extends 'delaySec' | 'cooldownSec' | 'reminderMin' | 'sensitivity'>(
    key: K,
    label: string,
    options: [Values[K], string][]
  ) => (
    <label className="row">
      {label}
      <select value={settings[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
  const check = (label: string, checked: boolean, onChange: (value: boolean) => void) => (
    <label className="row">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )

  return (
    <div className="settings">
      <h1>Settings</h1>

      <h2>Reactions</h2>
      {TRIGGERS.map(([trigger, label]) => (
        <label className="row" key={trigger}>
          {label}
          <select
            value={settings.reactions[trigger]}
            onChange={(e) =>
              set({ reactions: { ...settings.reactions, [trigger]: e.target.value as Reaction } })
            }
          >
            {REACTIONS.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      ))}
      {TRIGGERS.some(([t]) => ['lock', 'escalate'].includes(settings.reactions[t])) && (
        <p className="hint">
          The lock covers every display until you sit well for 3 seconds. Hold Esc for 3 seconds to get out at any time.
          It also ends by itself after 2 minutes, or if Upright loses sight of you.
        </p>
      )}
      <ForceToggle data={view.data} />
      <p className="hint">
        Shows a pop-up instead of notifications. It stays on top of your other windows until you fix your posture, but
        you can keep working and drag it aside. Off in Game and Meeting modes.
      </p>
      {choice('delaySec', 'React after', [
        [5, '5 seconds'],
        [10, '10 seconds'],
        [20, '20 seconds'],
        [30, '30 seconds'],
        [60, '1 minute']
      ])}
      {choice('cooldownSec', 'React again after', [
        [60, '1 minute'],
        [120, '2 minutes'],
        [300, '5 minutes'],
        [900, '15 minutes']
      ])}
      {check('Play a sound with notifications', settings.sound, (sound) => set({ sound }))}
      <div className="row">
        Check that they reach you
        <button onClick={() => window.upright.send({ type: 'test-notification' })}>Send a test</button>
      </div>
      {view.notificationsFailed ? (
        <NotificationsBlocked />
      ) : (
        <p className="hint">
          If no test appears, a Focus mode may be on, or macOS may be blocking them.{' '}
          <button className="plain" onClick={() => window.upright.send({ type: 'notification-settings' })}>
            Open macOS notification settings
          </button>
        </p>
      )}

      <h2>Detection</h2>
      {choice('sensitivity', 'Slouch sensitivity', [
        [-1, 'Only big slouches'],
        [0, 'As calibrated'],
        [1, 'Smaller slouches too']
      ])}
      {profile && (
        <div className="fields" key={profile.name + profile.cameraId}>
          <Field
            label="Too close under"
            value={Math.round(profile.tooCloseCm)}
            min={25}
            max={150}
            onSave={(tooCloseCm) => window.upright.send({ type: 'edit-profile', change: { tooCloseCm } })}
          />
          <Field
            label="Much too close under"
            value={profile.strongCm ?? STRONG_CM}
            min={20}
            max={150}
            onSave={(strongCm) => window.upright.send({ type: 'edit-profile', change: { strongCm } })}
          />
        </div>
      )}
      {check('Low power, checks once a second even while you slouch', settings.lowPower, (lowPower) => set({ lowPower }))}

      <h2>Movement</h2>
      {choice('reminderMin', 'Remind me to move', [
        [0, 'Never'],
        [20, 'Every 20 minutes'],
        [30, 'Every 30 minutes'],
        [45, 'Every 45 minutes'],
        [60, 'Every hour']
      ])}
      <p className="hint">
        No single posture is proven best, and moving often has better support. The 30 minutes is Upright's choice, not a
        medical rule.
      </p>

      <h2>Modes</h2>
      <p className="hint">
        Work uses your settings. Game notifies at most, and waits while the game is full screen. TV reacts after a
        minute and lets you recline. Meeting only changes the icon.
      </p>
      {check('Allow locking in Game mode', settings.gameLock, (gameLock) => set({ gameLock }))}
      {settings.gameLock && (
        <p className="hint">
          Run games in borderless windowed. In exclusive full screen the lock may stay hidden or minimize the game.
        </p>
      )}

      <h2>Hotkeys</h2>
      {(
        [
          ['mode', 'Next mode'],
          ['pause', 'Pause or resume']
        ] as const
      ).map(([key, label]) => (
        <Hotkey
          key={key}
          label={label}
          value={settings.hotkeys[key]}
          taken={view.hotkeysTaken.includes(settings.hotkeys[key])}
          onChange={(keys) => set({ hotkeys: { ...settings.hotkeys, [key]: keys } })}
        />
      ))}

      {view.launchAtLogin !== null && (
        <>
          <h2>Startup</h2>
          {check('Open when I log in', view.launchAtLogin, (value) =>
            window.upright.send({ type: 'launch-at-login', value })
          )}
        </>
      )}
      <div className="actions">
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

const SYMBOLS: Record<string, string> = { Control: '⌃', Alt: '⌥', Shift: '⇧', Command: '⌘' }

function Hotkey(props: { label: string; value: string; taken: boolean; onChange: (keys: string) => void }) {
  const { label, value, taken, onChange } = props
  const [listening, setListening] = useState(false)

  const press = (e: KeyboardEvent) => {
    if (!listening || e.key === 'Tab') return
    e.preventDefault()
    if (e.key === 'Escape') return setListening(false)
    if (e.key === 'Backspace') {
      setListening(false)
      return onChange('')
    }
    // `code`, because Option turns letters into symbols.
    const key = e.code.match(/^(?:Key|Digit)(.)$/)?.[1] ?? e.code.match(/^F\d+$/)?.[0]
    if (!key || !(e.ctrlKey || e.altKey || e.metaKey)) return
    setListening(false)
    onChange(
      [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command', key]
        .filter(Boolean)
        .join('+')
    )
  }
  const text = value ? value.split('+').map((k) => SYMBOLS[k] ?? k).join(' ') : 'None'
  return (
    <div className="row">
      <span>
        {label}
        {taken && <small role="alert">In use by another app</small>}
      </span>
      <button
        aria-label={`${label}: ${value || 'none'}. Press to change.`}
        onClick={() => setListening(true)}
        onKeyDown={press}
        onBlur={() => setListening(false)}
      >
        {listening ? 'Press keys, or Delete' : text}
      </button>
    </div>
  )
}
