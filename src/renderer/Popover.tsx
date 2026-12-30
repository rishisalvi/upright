import { useEffect } from 'react'
import { isPaused, seats } from '../shared/ipc'
import { tune } from '../shared/modes'
import { describe } from '../shared/text'
import { ModePicker, PauseButton, SnoozePicker } from './ModeControls'
import { CameraStatus, Distance } from './parts'
import { usePlumb } from './usePlumb'

export function Popover() {
  const { view, frame } = usePlumb()
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && window.plumb.send({ type: 'close-popover' })
    addEventListener('keydown', close)
    return () => removeEventListener('keydown', close)
  }, [])
  if (!view) return null
  const { data, camera } = view
  const seat = seats(data, camera.id).profile
  const profile = seat && tune(seat, data.mode, data.settings)
  const { title, detail } = describe(camera.status, frame, profile, data.snoozeUntil)
  return (
    <main className="popover">
      <header>
        <h1>{title}</h1>
        <p>{detail}</p>
      </header>
      <Distance frame={frame} profile={profile} />
      <CameraStatus status={camera.status} />
      <ModePicker data={data} />
      {!isPaused(data) && <SnoozePicker />}
      <div className="actions">
        <PauseButton data={data} primary />
        <button onClick={() => window.plumb.send({ type: 'open-live' })}>Open Plumb</button>
        <button onClick={() => window.plumb.send({ type: 'quit' })}>Quit</button>
      </div>
    </main>
  )
}
