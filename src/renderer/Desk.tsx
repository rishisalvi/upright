import { useState } from 'react'
import type { Settings } from '../shared/alerts'
import type { Profile } from '../shared/calibration'
import { distanceAdvice, screenAdvice } from '../shared/desk'

interface Props {
  profile: Profile
  settings: Settings
}

const DEFAULT_EYES = 45
const DEFAULT_TOP = 20

/** The user's numbers, or an example to look at until they are filled in. */
function deskOf({ distanceCm, eyeHeightCm, screenTopCm }: Profile, { screenHeightCm }: Settings) {
  const known = eyeHeightCm !== null && screenTopCm !== null
  const desk = {
    distanceCm,
    eyeHeightCm: eyeHeightCm ?? DEFAULT_EYES,
    screenTopCm: screenTopCm ?? DEFAULT_TOP,
    screenHeightCm
  }
  return { known, desk, advice: screenAdvice(desk) }
}
const instruction = (raise: number) =>
  raise > 0 ? `Raise screen ${raise} cm` : raise < 0 ? `Lower screen ${-raise} cm` : 'Screen height is good'

/** Side view in centimeters: eyes above x = 0, desk surface at y = 0, up is negative. */
export function DeskDiagram({ profile, settings }: Props) {
  const { known, desk, advice } = deskOf(profile, settings)
  const { distanceCm: d, eyeHeightCm: eye, screenTopCm: top, screenHeightCm: h } = desk
  const goal = top + advice.raiseCm
  const high = Math.max(eye, top, goal) + 24
  const drop = (degrees: number) => -eye + d * Math.tan((degrees * Math.PI) / 180)
  const move = advice.raiseCm !== 0
  return (
    <svg
      className="desk"
      viewBox={`-48 ${-high} ${d + 106} ${high + 74}`}
      role="img"
      aria-label={
        known
          ? `Side view. Eyes ${eye} cm above the desk and ${Math.round(d)} cm from the screen, whose top is ${top} cm above the desk. ${instruction(advice.raiseCm)}.`
          : 'Side view with example numbers.'
      }
    >
      <g className="person">
        <path d={`M -14 ${-eye + 22} C -20 ${-eye + 34} -20 0 -17 22`} strokeWidth="17" />
        <path d="M -15 24 H 22 V 68 H 32" strokeWidth="12" />
        <path d={`M -14 ${-eye + 26} L -11 -1 L 14 -4`} className="arm" strokeWidth="7" />
        <ellipse cx="-9" cy={-eye} rx="9" ry="12" />
      </g>
      <path className="furniture" d={`M 10 1.5 H ${d + 26} M ${d + 18} 3 V 72 M -34 33 H 12 M -14 35 V 72`} />

      <path className="gaze" d={`M 1 ${-eye} L ${d} ${drop(15)} V ${drop(20)} Z`} />
      <path className="level" d={`M 1 ${-eye} H ${d + 14}`} />
      <text x={d * 0.5} y={-eye - 2.5} textAnchor="middle">
        Eye level
      </text>

      <path className="screen" d={`M ${d} ${-top} V ${-top + h}`} />
      <path className="keys" d={`M ${d - 22} -1 H ${d}`} />
      {move && <path className="goal" d={`M ${d + 5} ${-goal} V ${-goal + h}`} />}

      <path className="measure" d={`M 0 ${-eye - 15} H ${d} M 0 ${-eye - 17} v 4 M ${d} ${-eye - 17} v 4`} />
      <text className="number" x={d / 2} y={-eye - 17.5} textAnchor="middle">
        {profile.measured ? '' : 'about '}
        {Math.round(d)} cm
      </text>
      {move && (
        <>
          <path className="measure" d={`M ${d + 12} ${-top} V ${-goal} m -2 0 h 4 M ${d + 10} ${-top} h 4`} />
          <text className="number" x={d + 16} y={-(top + goal) / 2 + 1.5}>
            {advice.raiseCm > 0 ? 'Up' : 'Down'} {Math.abs(advice.raiseCm)} cm
          </text>
        </>
      )}
    </svg>
  )
}

export function DeskGuide({ profile, settings, onClose }: Props & { onClose: () => void }) {
  const { known, advice } = deskOf(profile, settings)
  const { raiseCm, least, most } = advice
  const move = distanceAdvice(profile.distanceCm)
  const set = (change: Partial<Settings>) =>
    window.sproing.send({ type: 'update', data: { settings: { ...settings, ...change } } })
  const setProfile = (change: Partial<Profile>) => window.sproing.send({ type: 'edit-profile', change })

  return (
    <div className="guide">
      <h1>{known ? instruction(raiseCm) : 'Set up your desk'}</h1>
      <ol>
        <li>
          <b>Chair first.</b> Feet flat on the floor or a footrest, elbows close to your body and bent 90 to 120
          degrees.
        </li>
        <li>
          <b>Then distance.</b>{' '}
          {move === 0
            ? `${profile.measured ? '' : 'About '}${Math.round(profile.distanceCm)} cm is within the usual 50 to 100 cm.`
            : `Move the screen ${Math.abs(move)} cm ${move > 0 ? 'back' : 'closer'}, into the usual 50 to 100 cm. Then recalibrate.`}{' '}
          Keep it straight ahead.
        </li>
        <li>
          <b>Then screen height.</b>{' '}
          {known
            ? `Its top belongs ${Math.round(least)} to ${Math.round(most)} cm below your eyes. Yours is ${Math.round(advice.drop)} cm below.`
            : 'Fill in the numbers below. The picture shows an example until you do.'}
        </li>
      </ol>
      {known && raiseCm > 0 && (
        <p>
          Raising a laptop lifts its keyboard too high for your elbows. Use a stand with a separate keyboard and mouse.
        </p>
      )}
      {settings.multifocal && (
        <p>
          With bifocal or progressive lenses, a lower screen is often easier. If you tip your head back to read, go lower
          than this suggests.
        </p>
      )}
      <div className="fields">
        <Field label="Eyes above desk" value={profile.eyeHeightCm} min={10} max={120} onSave={(v) => setProfile({ eyeHeightCm: v })} />
        <Field label="Screen top above desk" value={profile.screenTopCm} min={5} max={120} onSave={(v) => setProfile({ screenTopCm: v })} />
        <Field label="Height of the screen itself" value={settings.screenHeightCm} min={10} max={100} onSave={(v) => set({ screenHeightCm: v })} />
      </div>
      <label className="row">
        I wear bifocals or progressives
        <input type="checkbox" checked={settings.multifocal} onChange={(e) => set({ multifocal: e.target.checked })} />
      </label>
      <p className="hint">
        Based on OSHA workstation guidance. No single posture is proven best, so change position often.
      </p>
      <div className="actions">
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

/** Saves on leaving the field or pressing Enter, and only a number in range. */
export function Field(props: { label: string; value: number | null; min: number; max: number; onSave: (value: number) => void }) {
  const { label, value, min, max, onSave } = props
  const [text, setText] = useState(String(value ?? ''))
  const number = Number(text)
  const valid = text === '' || (number >= min && number <= max)
  const save = () => {
    if (text !== '' && valid && number !== value) onSave(number)
  }
  return (
    <label>
      {label}
      <span>
        <input
          type="number"
          step="0.5"
          min={min}
          max={max}
          value={text}
          aria-invalid={!valid}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        {valid ? 'cm' : `${min} to ${max} cm`}
      </span>
    </label>
  )
}
