import type { Camera, CameraStatus, DetectorConfig } from '../shared/ipc'
import { readSignals, selectPerson } from '../shared/signals'
import { Tracker } from '../shared/tracker'
import { CameraError, closeCamera, openCamera } from './camera'
import { startDetection } from './detector'

const RETRY_MS = 10_000

let config: DetectorConfig = { on: false, cameraId: null, profile: null, fps: 3, landmarks: false }
let tracker: Tracker | null = null
let track: MediaStreamTrack | null = null
let release = () => {}
let retry: ReturnType<typeof setTimeout> | undefined
/** Changes on every restart, so work started for an older one can tell it is stale. */
let run = 0

/** Pictures per second from the camera. In the background, few more than get checked. */
const cameraRate = () => (config.landmarks || config.fps > 3 ? 15 : 5)

function setCameraRate() {
  track?.applyConstraints({ ...track.getConstraints(), frameRate: { ideal: cameraRate() } }).catch(console.error)
}

async function report(status: CameraStatus, id: string | null = null) {
  const mine = run
  const devices = (await navigator.mediaDevices.enumerateDevices())
    .filter((d) => d.kind === 'videoinput' && d.deviceId)
    .map((d) => ({ id: d.deviceId, label: d.label }))
  if (mine === run) window.upright.send({ type: 'camera', camera: { status, id, devices } satisfies Camera })
}

async function restart() {
  const mine = ++run
  clearTimeout(retry)
  retry = undefined
  release()
  release = () => {}
  tracker = null
  track = null
  if (!config.on) return report('off')
  await report('starting')

  const fail = (error: unknown) => {
    if (mine !== run) return
    const status = error instanceof CameraError ? error.problem : 'failed'
    release()
    release = () => {}
    void report(status)
    // Denied needs the user and an app restart, so asking again would not help.
    if (status !== 'denied') retry = setTimeout(restart, RETRY_MS)
  }
  try {
    const rate = cameraRate()
    const stream = await openCamera(config.cameraId, rate)
    if (mine !== run) return closeCamera(stream)
    release = () => closeCamera(stream)
    track = stream.getVideoTracks()[0]!
    if (rate !== cameraRate()) setCameraRate()
    track.addEventListener('ended', () => fail(new CameraError('disconnected')))

    const video = document.createElement('video')
    video.muted = true
    video.srcObject = stream
    await video.play()
    const stop = await startDetection(
      video,
      () => (config.fps === 3 && !config.landmarks && tracker?.settled ? 1 : config.fps),
      (detection, ms) => {
        const { profile } = config
        // Compared by value, because every message brings a fresh copy.
        if (JSON.stringify(tracker?.profile ?? null) !== JSON.stringify(profile)) {
          tracker = profile && new Tracker(profile)
        }
        const landmarks = selectPerson(detection, profile?.anchor ?? null)
        const signals = readSignals(landmarks)
        const reading = tracker?.push(performance.now(), signals) ?? null
        window.upright.send({
          type: 'frame',
          frame: { signals, reading, landmarks: config.landmarks ? landmarks : null, ms }
        })
      },
      () => fail(null)
    )
    if (mine !== run) return stop()
    release = () => {
      stop()
      closeCamera(stream)
    }
    void report('on', track.getSettings().deviceId ?? null)
  } catch (error) {
    console.error(error)
    fail(error)
  }
}

window.upright.on('detect', (next) => {
  const changed = next.on !== config.on || next.cameraId !== config.cameraId
  const before = cameraRate()
  config = next
  if (changed) void restart()
  else if (cameraRate() !== before) setCameraRate()
})
navigator.mediaDevices.addEventListener('devicechange', () => {
  if (retry && config.on) void restart()
})
