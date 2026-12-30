import { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import faceModel from '../../resources/models/face_landmarker.task?url'
import poseModel from '../../resources/models/pose_landmarker_lite.task?url'
import type { Detection } from '../shared/signals'

async function loadModels() {
  const fileset = { wasmLoaderPath, wasmBinaryPath }
  const [face, pose] = await Promise.all([
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: faceModel, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 2,
      outputFacialTransformationMatrixes: true
    }),
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: poseModel, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 2
    })
  ])
  return { face, pose }
}

let models: ReturnType<typeof loadModels> | undefined

/** Analyzes `video` until the returned function is called. */
export async function startDetection(
  video: HTMLVideoElement,
  /** Read before every frame, so the rate can change without restarting the camera. */
  framesPerSecond: () => number,
  onFrame: (detection: Detection, analysisMs: number) => void,
  onError: () => void
): Promise<() => void> {
  models ??= loadModels()
  const { face, pose } = await models.catch((error) => {
    models = undefined
    throw error
  })

  // A timer, because requestAnimationFrame stops when the window is hidden.
  let timer: ReturnType<typeof setTimeout>
  const next = () => (timer = setTimeout(analyze, 1000 / framesPerSecond()))
  const analyze = () => {
    next()
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
    try {
      const start = performance.now()
      const f = face.detectForVideo(video, start)
      // A body without a face is never used.
      const poses = f.faceLandmarks.length ? pose.detectForVideo(video, start).landmarks : []
      onFrame(
        {
          aspect: video.videoWidth / video.videoHeight,
          faces: f.faceLandmarks.map((points, i) => ({
            points,
            matrix: f.facialTransformationMatrixes[i]?.data ?? null
          })),
          poses
        },
        performance.now() - start
      )
    } catch (error) {
      console.error(error)
      clearTimeout(timer)
      onError()
    }
  }
  next()
  return () => clearTimeout(timer)
}
