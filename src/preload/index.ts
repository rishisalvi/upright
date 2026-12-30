import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/ipc'

const bridge: Bridge = {
  send: (message) => ipcRenderer.send('message', message),
  on: (channel, listener) => {
    const handler = (_event: unknown, value: any) => listener(value)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.off(channel, handler)
  }
}
contextBridge.exposeInMainWorld('sproing', bridge)
