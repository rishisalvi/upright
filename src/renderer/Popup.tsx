import { seats } from '../shared/ipc'
import { tune } from '../shared/modes'
import { lockText } from '../shared/text'
import { Spring } from './Spring'
import { useUpright } from './useUpright'

/** Force mode's pop-up. It has no close button: good posture closes it. */
export function Popup() {
  const { view, frame } = useUpright()
  if (!view) return null
  const { data, camera } = view
  const seat = seats(data, camera.id).profile
  const reading = frame?.reading
  return (
    <main className="popover popup" role="alertdialog" aria-labelledby="fix" aria-describedby="how">
      <div className="lcd readout">
        <Spring score={reading?.score ?? null} good={reading?.state === 'good'} />
        <div>
          <h1 id="fix" aria-live="assertive">
            {reading && seat ? lockText(reading, tune(seat, data.mode, data.settings)) : 'Sit well to continue'}
          </h1>
          <p id="how">I will go away once you do.</p>
        </div>
      </div>
      <p className="hint">Need me gone now? Click the spring in the menu bar and turn off Force mode.</p>
    </main>
  )
}
