import { useEffect, useRef, useState } from 'react'
import { addProfile, isPaused, seats, togglePause, type Data } from '../shared/ipc'
import { tune } from '../shared/modes'
import { describe } from '../shared/text'
import { Calibrate } from './Calibrate'
import { closeCamera, openCamera } from './camera'
import { Cord } from './Cord'
import { DeskDiagram, DeskGuide } from './Desk'
import { HistoryCharts, HistoryPanel } from './History'
import { ModePicker } from './ModeControls'
import { drawLandmarks } from './overlay'
import { CameraStatus, Distance } from './parts'
import { Settings } from './Settings'
import { SignalList } from './SignalList'
import { usePlumb } from './usePlumb'

/** Where Plumb kept calibrations before it ran in the background. */
const OLD_KEY = 'plumb.v1'

export function Live() {
  const { view, frame } = usePlumb()
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [panel, setPanel] = useState<'status' | 'calibrate' | 'settings' | 'desk' | 'history'>('status')
  const [overlay, setOverlay] = useState(true)

  const status = view?.camera.status ?? 'off'
  const cameraId = view?.camera.id ?? null
  const live = status === 'on'
  const calibrating = panel === 'calibrate' && cameraId !== null

  // Preview only. Detection has its own window and keeps running when this one closes.
  useEffect(() => {
    if (!live) return
    let stream: MediaStream | undefined
    let cancelled = false
    openCamera(cameraId).then(
      (opened) => {
        if (cancelled) return closeCamera(opened)
        stream = opened
        video.current!.srcObject = opened
        void video.current!.play().catch(() => {}) // interrupted by closing
      },
      (error) => console.error('No preview:', error)
    )
    return () => {
      cancelled = true
      if (stream) closeCamera(stream)
      if (video.current) video.current.srcObject = null
    }
  }, [live, cameraId])

  useEffect(() => {
    if (canvas.current) drawLandmarks(canvas.current, overlay && frame ? frame.landmarks : null)
  }, [frame, overlay])

  useEffect(() => {
    window.plumb.send({ type: 'calibrating', value: calibrating })
  }, [calibrating])

  useEffect(() => {
    const old = localStorage.getItem(OLD_KEY)
    if (!view || !old) return
    const { profiles = [], active = -1, cameraId = null } = JSON.parse(old) as Partial<Data>
    // Forget the old copy only once the new one is known to hold it.
    if (view.data.profiles.length || !profiles.length) localStorage.removeItem(OLD_KEY)
    else update({ profiles, active, cameraId })
  }, [view])

  if (!view) return null
  const { data, camera } = view
  const { here, profile: seat } = seats(data, camera.id)
  const profile = seat && tune(seat, data.mode, data.settings)
  const { title, detail } = describe(status, frame, profile, data.snoozeUntil)
  const problem = status !== 'off' && status !== 'starting' && !live
  const picture = panel === 'history' || (panel === 'desk' && seat !== null)
  const score = frame?.reading?.score ?? null

  return (
    <main>
      <section className="stage" aria-label="Camera preview">
        {panel === 'desk' && seat && <DeskDiagram profile={seat} settings={data.settings} />}
        {panel === 'history' && <HistoryCharts history={view.history} />}
        <div className="mirror" hidden={!live || picture}>
          <video ref={video} muted playsInline />
          <canvas ref={canvas} />
        </div>
        {!live && !picture && (
          <p className="notice" role={problem ? 'alert' : undefined}>
            {problem
              ? detail
              : status === 'starting'
                ? 'Starting the camera'
                : 'The camera is off. Video stays on this Mac and is never saved.'}
          </p>
        )}
      </section>

      {panel === 'status' && <Cord score={score} profile={profile} />}

      <section className="panel" data-wide={panel !== 'status'}>
        {calibrating ? (
          <Calibrate
            cameraId={cameraId}
            previous={seat}
            signals={frame?.signals ?? null}
            onSave={(p) => {
              update(addProfile(data, { ...p, strongCm: seat?.strongCm }))
              setPanel('status')
            }}
            onCancel={() => setPanel('status')}
          />
        ) : panel === 'settings' ? (
          <Settings view={view} profile={seat} onClose={() => setPanel('status')} />
        ) : panel === 'desk' && seat ? (
          <DeskGuide profile={seat} settings={data.settings} onClose={() => setPanel('status')} />
        ) : panel === 'history' ? (
          <HistoryPanel history={view.history} onClose={() => setPanel('status')} />
        ) : (
          <>
            <header aria-live="polite">
              <h1>{title}</h1>
              {!problem && <p>{detail}</p>}
            </header>
            <Distance frame={frame} profile={profile} />

            <div className="actions">
              {live && (
                <button className={profile ? undefined : 'primary'} onClick={() => setPanel('calibrate')}>
                  {profile ? 'Recalibrate' : 'Calibrate'}
                </button>
              )}
              {seat && <button onClick={() => setPanel('desk')}>Desk setup</button>}
              <button
                onClick={() => {
                  window.plumb.send({ type: 'ready' }) // for totals up to this moment
                  setPanel('history')
                }}
              >
                History
              </button>
              <button onClick={() => setPanel('settings')}>Settings</button>
            </div>

            {view.notificationsFailed && (
              <p className="hint" role="alert">
                macOS did not show Plumb's last notification. Check System Settings, Notifications. The menu bar icon
                still changes.
              </p>
            )}

            {frame && (
              <details>
                <summary>Raw signals</summary>
                <SignalList signals={frame.signals} ms={frame.ms} />
              </details>
            )}

            <div className="controls">
              <ModePicker data={data} />
              {here.length > 1 && (
                <label>
                  Seat
                  <select
                    value={data.profiles.indexOf(seat!)}
                    onChange={(e) => update({ active: Number(e.target.value) })}
                  >
                    {here.map((p) => (
                      <option key={p.name + p.cameraId} value={data.profiles.indexOf(p)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {camera.devices.length > 1 && (
                <label>
                  Camera
                  <select value={camera.id ?? data.cameraId ?? ''} onChange={(e) => update({ cameraId: e.target.value })}>
                    {camera.id === null && <option value={data.cameraId ?? ''}>Not connected</option>}
                    {camera.devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Show landmarks
                <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
              </label>
              {data.profiles.length > 0 && (
                <button
                  className="plain"
                  onClick={() => {
                    if (confirm('Delete every calibration, setting and history total saved on this Mac?')) {
                      window.plumb.send({ type: 'delete-all' })
                    }
                  }}
                >
                  Delete saved data
                </button>
              )}
            </div>
          </>
        )}

        <footer>
          <CameraStatus status={status} />
          <button
            className={isPaused(data) ? 'primary' : undefined}
            onClick={() => {
              if (!isPaused(data) && calibrating) setPanel('status')
              update(togglePause(data))
            }}
          >
            {isPaused(data) ? 'Turn camera on' : 'Turn camera off'}
          </button>
        </footer>
      </section>
    </main>
  )
}

const update = (data: Partial<Data>) => window.plumb.send({ type: 'update', data })
