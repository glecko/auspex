import { contextBridge, ipcRenderer } from 'electron'
import type { PrintApi } from './api'

const api: PrintApi = {
  onJob: (listener) => void ipcRenderer.on('print:job', (_event, job) => listener(job)),
  ready: (result) => ipcRenderer.send('print:ready', result),
}

contextBridge.exposeInMainWorld('auspexPrint', api)
