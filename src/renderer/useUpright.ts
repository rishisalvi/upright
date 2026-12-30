import { useEffect, useState } from 'react'
import type { Frame, View } from '../shared/ipc'

export function useUpright() {
  const [view, setView] = useState<View | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  useEffect(() => {
    const stop = [window.upright.on('view', setView), window.upright.on('frame', setFrame)]
    window.upright.send({ type: 'ready' })
    return () => stop.forEach((off) => off())
  }, [])
  return { view, frame }
}
