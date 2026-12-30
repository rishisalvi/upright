import { createRoot } from 'react-dom/client'
import type { Bridge } from '../shared/ipc'
import './style.css'

declare global {
  interface Window {
    plumb: Bridge
  }
}

const page = location.hash.slice(1)
document.body.dataset.page = page
if (page === 'detector') {
  await import('./detector-window')
  window.plumb.send({ type: 'ready' })
} else {
  const Page =
    page === 'lock'
      ? (await import('./LockScreen')).LockScreen
      : page === 'popover'
        ? (await import('./Popover')).Popover
        : (await import('./Live')).Live
  createRoot(document.getElementById('root')!).render(<Page />)
}
