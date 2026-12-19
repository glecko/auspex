import { contextBridge, ipcRenderer } from 'electron'
import type { TvApi } from './api'

const api: TvApi = {
  get: () => ipcRenderer.invoke('tv:get'),
  onView: (listener) => void ipcRenderer.on('tv:view', (_event, view) => listener(view)),
}

contextBridge.exposeInMainWorld('auspexTv', api)
