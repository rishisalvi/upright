import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  calibrate,
  type CalibrationProblem,
  type Profile,
  type ProfileInput,
  type Samples
} from '../shared/calibration'
import type { Signals } from '../shared/signals'

const READY_MS = 3000
const RECORD_MS = 5000
const MIN_FRAMES = 8

const POSES: { key: keyof Samples; title: string; text: string }[] = [
  { key: 'good', title: 'Sit well', text: 'Sit upright or slightly reclined, shoulders relaxed, at the distance you measured. Look at the screen.' },
  { key: 'slouch', title: 'Now slouch', text: 'Sink the way you do late in the day, without rolling your chair. Look at the screen.' },
  { key: 'lean', title: 'Now lean in', text: 'Lean toward the screen as if reading small text.' }
]

const PROBLEM_TEXT: Record<CalibrationProblem, string> = {
  slouch_overlap: 'Your upright and slouched samples look too alike.',
  distance_overlap: 'Your normal and leaning-in distances are too alike.'
}

interface Props {
  cameraId: string
  previous: Profile | null
  /** A new object for every analyzed frame. */
  signals: Signals | null
  onSave: (profile: Profile) => void
  onCancel: () => void
}

type Phase = { name: 'idle' } | { name: 'ready' | 'recording'; until: number }

export function Calibrate({ cameraId, previous, signals, onSave, onCancel }: Props) {
  const [input, setInput] = useState<ProfileInput | null>(null)
  const [step, setStep] = useState(0)
  const [phase, setPhase] = useState<Phase>({ name: 'idle' })
  const [lost, setLost] = useState(false)
  const [result, setResult] = useState<ReturnType<typeof calibrate> | null>(null)
  const samples = useRef<Samples>({ good: [], slouch: [], lean: [] })
  const heading = useRef<HTMLHeadingElement>(null)
  const pose = POSES[step]

  // Each step replaces the last, so move screen readers and keyboard focus along with it.
  useEffect(() => heading.current?.focus(), [input, step, result])

  useEffect(() => {
    if (phase.name === 'recording' && pose && signals && signals.confidence !== 'none') {
      samples.current[pose.key].push(signals)
    }
  }, [signals])

  useEffect(() => {
    if (phase.name === 'idle' || !pose || !input) return
    const timer = setTimeout(() => {
      if (phase.name === 'ready') {
        samples.current[pose.key] = []
        return setPhase({ name: 'recording', until: Date.now() + RECORD_MS })
      }
      setPhase({ name: 'idle' })
      if (samples.current[pose.key].length < MIN_FRAMES) return setLost(true)
      setStep(step + 1)
      if (step === POSES.length - 1) setResult(calibrate(input, samples.current))
    }, phase.until - Date.now())
    return () => clearTimeout(timer)
  }, [phase])

  const restart = () => {
    setResult(null)
    setStep(0)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const number = (key: string) => Number(data.get(key)) || null
    setInput({
      cameraId,
      name: String(data.get('name')).trim() || 'Desk',
      distanceCm: number('distance'),
      eyeHeightCm: number('eyes'),
      screenTopCm: number('screen')
    })
  }

  if (!input) {
    return (
      <form className="calibrate" onSubmit={submit}>
        <h1 ref={heading} tabIndex={-1}>
          Set up your seat
        </h1>
        <ol>
          <li>Set your chair so your feet are flat and your elbows bend 90 to 120 degrees.</li>
          <li>Sit 50 to 100 cm from the screen, directly in front of it.</li>
          <li>Tilt the screen until your face and shoulders are in the picture, then leave it there.</li>
          <li>If your Mac has Center Stage, turn it off in the menu bar's video menu. It zooms and throws off distance.</li>
        </ol>
        <div className="fields">
          <label>
            Name this seat
            <input name="name" maxLength={30} defaultValue={previous?.name ?? 'Desk'} />
          </label>
          <Centimeters name="distance" label="Eyes to screen" min={30} max={200} value={previous?.measured ? previous.distanceCm : null} />
          <Centimeters name="eyes" label="Eyes above desk" min={10} max={120} value={previous?.eyeHeightCm} />
          <Centimeters name="screen" label="Screen top above desk" min={5} max={120} value={previous?.screenTopCm} />
        </div>
        <p className="hint">Use a tape measure. Leave a box empty to skip it, but distance will then be approximate.</p>
        <div className="actions">
          <button className="primary">Continue</button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    )
  }

  if (result) {
    const { profile, problems } = result
    const noShoulders = !profile.features.earShoulderGap && !profile.features.faceToShoulders
    return (
      <div className="calibrate">
        <h1 ref={heading} tabIndex={-1}>
          {problems.length ? 'Not clear enough yet' : 'Upright knows your posture'}
        </h1>
        {problems.length ? (
          <>
            {problems.map((p) => (
              <p key={p}>{PROBLEM_TEXT[p]}</p>
            ))}
            <p>Add light in front of you, or move the camera so your shoulders are in the picture, then record again.</p>
          </>
        ) : (
          <>
            <p>
              Your usual distance is {profile.measured ? '' : 'about '}
              {Math.round(profile.distanceCm)} cm. Upright will call it too close under {Math.round(profile.tooCloseCm)} cm.
            </p>
            {noShoulders && <p>Your shoulders did not help tell the poses apart, so slouch readings will be less certain.</p>}
            <p>Recalibrate if you change the tilt of your screen.</p>
          </>
        )}
        <div className="actions">
          {!problems.length && (
            <button className="primary" onClick={() => onSave(profile)}>
              Save
            </button>
          )}
          <button className={problems.length ? 'primary' : undefined} onClick={restart}>
            Record again
          </button>
          <button onClick={onCancel}>Cancel</button>
        </div>
      </div>
    )
  }

  if (!pose) return null
  const start = () => {
    setLost(false)
    setPhase({ name: 'ready', until: Date.now() + READY_MS })
  }
  return (
    <div className="calibrate">
      <h1 ref={heading} tabIndex={-1}>
        {pose.title}
      </h1>
      <p>{pose.text}</p>
      <div className="recorder" data-phase={phase.name} role="status">
        {phase.name === 'idle' && lost && 'Upright lost sight of you. Get your face in the picture and try again.'}
        {phase.name === 'ready' && 'Get into position'}
        {phase.name === 'recording' && 'Recording, hold still'}
        {phase.name !== 'idle' && <i key={phase.name} />}
      </div>
      <p className="hint">Pose {step + 1} of 3. Only measurements are kept, never pictures.</p>
      <div className="actions">
        <button className="primary" onClick={start} disabled={phase.name !== 'idle'}>
          Record 5 seconds
        </button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}

function Centimeters(props: { name: string; label: string; min: number; max: number; value?: number | null }) {
  return (
    <label>
      {props.label}
      <span>
        <input
          type="number"
          name={props.name}
          min={props.min}
          max={props.max}
          step="0.5"
          defaultValue={props.value ?? ''}
        />
        cm
      </span>
    </label>
  )
}
