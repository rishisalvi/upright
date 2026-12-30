import { FaceLandmarker } from '@mediapipe/tasks-vision'
import type { Landmarks } from '../shared/signals'

const FACE_LINES = [
  ...FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
  ...FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS,
  ...FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS
]
const POSE_LINES = [
  { start: 11, end: 12 },
  { start: 7, end: 11 },
  { start: 8, end: 12 }
]

export function drawLandmarks(canvas: HTMLCanvasElement, landmarks: Landmarks | null) {
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!landmarks) return
  // Same shape as the video, so CSS crops both identically. Small, so the lines come out as chunky pixels.
  const height = (canvas.height = 240)
  const width = (canvas.width = Math.round(height * landmarks.aspect))

  const stroke = (points: Landmarks['face'], lines: { start: number; end: number }[]) => {
    if (!points) return
    ctx.beginPath()
    for (const { start, end } of lines) {
      const [a, b] = [points[start]!, points[end]!]
      ctx.moveTo(a.x * width, a.y * height)
      ctx.lineTo(b.x * width, b.y * height)
    }
    ctx.stroke()
  }
  // Dark under light, so the lines read on any background.
  for (const [color, thickness] of [['#14261c', 4], ['#ff8a4a', 1.5]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = thickness
    stroke(landmarks.face, FACE_LINES)
    stroke(landmarks.pose, POSE_LINES)
  }
}
