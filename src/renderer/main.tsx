import { createRoot } from 'react-dom/client'
import type { Bridge } from '../shared/ipc'
import '@fontsource/jersey-10/latin-400.css'
import './style.css'

declare global {
  interface Window {
    upright: Bridge
  }
}

const page = location.hash.slice(1)
document.body.dataset.page = page
if (page === 'detector') {
  await import('./detector-window')
  window.upright.send({ type: 'ready' })
} else {
  const Page =
    page === 'lock'
      ? (await import('./LockScreen')).LockScreen
      : page === 'popup'
        ? (await import('./Popup')).Popup
      : page === 'popover'
        ? (await import('./Popover')).Popover
        : (await import('./Live')).Live
  createRoot(document.getElementById('root')!).render(<Page />)
}
