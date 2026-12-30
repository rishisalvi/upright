import { Worker } from 'node:worker_threads'

// Counts its own ticks rather than reading a clock, so sleep does not look like a freeze.
const CODE = `
const { parentPort } = require('node:worker_threads')
let missed = 0
parentPort.on('message', () => { missed = 0 })
setInterval(() => { if (++missed >= 5) process.kill(process.pid, 'SIGKILL') }, 1000)`

/**
 * While a lock is up, ends Sproing if its main thread freezes for about 5 seconds. Nothing inside a frozen
 * app could remove the overlay, but macOS removes every window of a process that is gone.
 */
export function startWatchdog(): () => void {
  const worker = new Worker(CODE, { eval: true })
  worker.on('error', (error) => console.error('Watchdog failed:', error))
  const beat = setInterval(() => worker.postMessage(null), 1000)
  return () => {
    clearInterval(beat)
    void worker.terminate()
  }
}
