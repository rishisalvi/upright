import { useEffect, useState } from 'react'
import type { Frame, View } from '../shared/ipc'

export function useSproing() {
  const [view, setView] = useState<View | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  useEffect(() => {
    const stop = [window.sproing.on('view', setView), window.sproing.on('frame', setFrame)]
    window.sproing.send({ type: 'ready' })
    return () => stop.forEach((off) => off())
  }, [])
  return { view, frame }
}
