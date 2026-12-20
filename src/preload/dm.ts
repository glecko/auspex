import { contextBridge, ipcRenderer } from 'electron'
import type { DmApi } from './api'

const api: DmApi = {
  get: () => ipcRenderer.invoke('dm:get'),
  onSnapshot: (listener) => void ipcRenderer.on('dm:snapshot', (_event, snapshot) => listener(snapshot)),
  dispatch: (action) => ipcRenderer.invoke('dm:dispatch', action),
  undo: () => ipcRenderer.invoke('dm:undo'),
  redo: () => ipcRenderer.invoke('dm:redo'),
  toggleTv: () => ipcRenderer.invoke('dm:toggleTv'),
  resolve: (path, keepMine) => ipcRenderer.invoke('dm:resolve', path, keepMine),
  open: (folder) => ipcRenderer.invoke('dm:open', folder),
  close: () => ipcRenderer.invoke('dm:close'),
  create: (name) => ipcRenderer.invoke('dm:create', name),
  openLink: (url) => ipcRenderer.invoke('dm:openLink', url),
  videoTitle: (url) => ipcRenderer.invoke('dm:videoTitle', url),
  copyText: (id) => ipcRenderer.invoke('dm:copyText', id),
  addMedia: (name, bytes) => ipcRenderer.invoke('dm:addMedia', name, bytes),
  print: (title, pages) => ipcRenderer.invoke('dm:print', title, pages),
  openPrints: () => ipcRenderer.invoke('dm:openPrints'),
}

contextBridge.exposeInMainWorld('auspex', api)
