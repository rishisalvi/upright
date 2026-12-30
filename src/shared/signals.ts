export interface Point {
  x: number
  y: number
  visibility?: number
}

/** Everyone found in one frame, straight from MediaPipe. Points are normalized 0-1 per axis. */
export interface Detection {
  aspect: number
  faces: { points: Point[]; matrix: number[] | null }[]
  poses: Point[][]
}

/** One person in one frame. */
export interface Landmarks {
  aspect: number
  face: Point[] | null
  /** Column-major 4x4 head transform. */
  faceMatrix: number[] | null
  pose: Point[] | null
}

/** Lengths are fractions of frame height. Angles are degrees relative to the camera. */
export interface Signals {
  confidence: 'full' | 'face_only' | 'none'
  faceSize: number | null
  irisWidth: number | null
  eyeX: number | null
  eyeHeight: number | null
  headPitch: number | null
  headTurn: number | null
  earShoulderGap: number | null
  faceToShoulders: number | null
  shoulderTilt: number | null
}

const FACE = { noseTip: 1, eyeR: 33, eyeL: 263, irisR: [469, 471], irisL: [474, 476] } as const
const POSE = { nose: 0, earL: 7, earR: 8, shoulderL: 11, shoulderR: 12 } as const
const MIN_VISIBILITY = 0.5
/** Past this turn the eye-distance correction amplifies noise more than it corrects. */
const MAX_TURN = 45

const deg = (rad: number) => (rad * 180) / Math.PI

const inFrame = (p: Point) =>
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 1) >= MIN_VISIBILITY

export interface Anchor {
  faceSize: number
  eyeX: number
  eyeHeight: number
}

/** Picks the face closest to the calibrated size and place, or the largest face without one. */
export function selectPerson({ aspect, faces, poses }: Detection, anchor: Anchor | null): Landmarks {
  const mismatch = ({ points, matrix }: Detection['faces'][number]) => {
    const s = readSignals({ aspect, face: points, faceMatrix: matrix, pose: null })
    if (!anchor) return -s.faceSize!
    return (
      Math.abs(Math.log(s.faceSize! / anchor.faceSize)) +
      Math.hypot((s.eyeX! - anchor.eyeX) * aspect, s.eyeHeight! - anchor.eyeHeight)
    )
  }
  const face = faces.toSorted((a, b) => mismatch(a) - mismatch(b))[0]
  if (!face) return { aspect, face: null, faceMatrix: null, pose: null }

  // A body only counts if its nose is on this face, so a bystander's shoulders are never used.
  const nose = face.points[FACE.noseTip]!
  const reach = readSignals({ aspect, face: face.points, faceMatrix: face.matrix, pose: null }).faceSize!
  const offset = (p: Point[]) => Math.hypot((p[POSE.nose]!.x - nose.x) * aspect, p[POSE.nose]!.y - nose.y)
  const pose = poses.toSorted((a, b) => offset(a) - offset(b))[0]
  return {
    aspect,
    face: face.points,
    faceMatrix: face.matrix,
    pose: pose && offset(pose) < reach ? pose : null
  }
}

export function readSignals({ aspect, face, faceMatrix, pose }: Landmarks): Signals {
  const signals: Signals = {
    confidence: 'none',
    faceSize: null,
    irisWidth: null,
    eyeX: null,
    eyeHeight: null,
    headPitch: null,
    headTurn: null,
    earShoulderGap: null,
    faceToShoulders: null,
    shoulderTilt: null
  }
  if (!face?.length) return signals
  signals.confidence = 'face_only'

  const dist = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)

  if (faceMatrix) {
    // The third column is the direction the face points, in camera space (y up).
    const [x, y, z] = [faceMatrix[8]!, faceMatrix[9]!, faceMatrix[10]!]
    signals.headTurn = deg(Math.atan2(x, z))
    signals.headPitch = deg(Math.atan2(-y, Math.hypot(x, z)))
  }

  const eyeR = face[FACE.eyeR]!
  const eyeL = face[FACE.eyeL]!
  const turn = Math.min(Math.abs(signals.headTurn ?? 0), MAX_TURN)
  signals.faceSize = dist(eyeR, eyeL) / Math.cos((turn * Math.PI) / 180)
  signals.eyeX = (eyeR.x + eyeL.x) / 2
  signals.eyeHeight = 1 - (eyeR.y + eyeL.y) / 2
  // The nearer iris is the less foreshortened one.
  signals.irisWidth = Math.max(
    dist(face[FACE.irisR[0]]!, face[FACE.irisR[1]]!),
    dist(face[FACE.irisL[0]]!, face[FACE.irisL[1]]!)
  )

  const left = pose?.[POSE.shoulderL]
  const right = pose?.[POSE.shoulderR]
  if (!pose || !left || !right || !inFrame(left) || !inFrame(right)) return signals

  const shoulders = dist(left, right)
  if (shoulders === 0) return signals
  signals.confidence = 'full'
  const earY = (pose[POSE.earL]!.y + pose[POSE.earR]!.y) / 2
  signals.earShoulderGap = ((left.y + right.y) / 2 - earY) / shoulders
  signals.faceToShoulders = signals.faceSize / shoulders
  signals.shoulderTilt = deg(Math.atan2(right.y - left.y, Math.abs(left.x - right.x) * aspect))
  return signals
}
