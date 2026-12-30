import { useEffect } from 'react'
import { isPaused, seats } from '../shared/ipc'
import { tune } from '../shared/modes'
import { describe } from '../shared/text'
import { ForceToggle, ModePicker, PauseButton, SnoozePicker } from './ModeControls'
import { CameraStatus, Distance, NotificationsBlocked } from './parts'
import { Spring } from './Spring'
import { useUpright } from './useUpright'

export function Popover() {
  const { view, frame } = useUpright()
  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && window.upright.send({ type: 'close-popover' })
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
      <div className="lcd readout">
        <Spring score={frame?.reading?.score ?? null} good={frame?.reading?.state === 'good'} />
        <div>
          <header>
            <h1>{title}</h1>
            <p>{detail}</p>
          </header>
          <Distance frame={frame} profile={profile} />
        </div>
      </div>
      <CameraStatus status={camera.status} />
      <ModePicker data={data} />
      {!isPaused(data) && <SnoozePicker />}
      <ForceToggle data={data} />
      {view.notificationsFailed && <NotificationsBlocked />}
      <div className="actions">
        <PauseButton data={data} primary />
        <button onClick={() => window.upright.send({ type: 'open-live' })}>Open Upright</button>
        <button onClick={() => window.upright.send({ type: 'quit' })}>Quit</button>
      </div>
    </main>
  )
}
