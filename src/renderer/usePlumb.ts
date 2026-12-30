import { useEffect, useState } from 'react'
import type { Frame, View } from '../shared/ipc'

export function usePlumb() {
  const [view, setView] = useState<View | null>(null)
  const [frame, setFrame] = useState<Frame | null>(null)
  useEffect(() => {
    const stop = [window.plumb.on('view', setView), window.plumb.on('frame', setFrame)]
    window.plumb.send({ type: 'ready' })
    return () => stop.forEach((off) => off())
  }, [])
  return { view, frame }
}
