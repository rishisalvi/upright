import type { CameraProblem } from '../shared/ipc'

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem) {
    super(problem)
  }
}

const PROBLEMS: Record<string, CameraProblem> = {
  NotAllowedError: 'denied',
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
  NotReadableError: 'busy',
  AbortError: 'busy'
}

export async function openCamera(deviceId: string | null, frameRate = 15): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: frameRate },
        ...(deviceId && { deviceId: { exact: deviceId } })
      }
    })
  } catch (error) {
    throw new CameraError(PROBLEMS[(error as DOMException).name] ?? 'failed')
  }
}

export function closeCamera(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}
