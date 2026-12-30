import { irisDistance, type Profile } from '../shared/calibration'
import type { CameraStatus as Status, Frame } from '../shared/ipc'

export function CameraStatus({ status }: { status: Status }) {
  const on = status === 'on' || status === 'starting'
  return (
    <span className="status" data-on={on} role="status">
      {status === 'starting' ? 'Camera starting' : on ? 'Camera on' : 'Camera off'}
    </span>
  )
}

export function NotificationsBlocked() {
  return (
    <div className="blocked" role="alert">
      <p>Notifications are blocked.</p>
      <button className="primary" onClick={() => window.upright.send({ type: 'notification-settings' })}>
        Allow them
      </button>
    </div>
  )
}

export function Distance({ frame, profile }: { frame: Frame | null; profile: Profile | null }) {
  if (!frame) return null
  const { reading, signals } = frame
  const cm = reading ? reading.distanceCm : irisDistance(signals)
  if (cm === null) return null
  return (
    <p className="distance">
      <strong>{Math.round(cm)} cm</strong> from the{' '}
      {reading && profile?.measured ? 'screen' : 'camera, approximate'}
    </p>
  )
}
