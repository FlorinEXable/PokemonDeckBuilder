import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, type AppApi } from '../shared/api'

const api: AppApi = {
  getStatus: () => ipcRenderer.invoke(CHANNELS.getStatus),
  getSetting: (key) => ipcRenderer.invoke(CHANNELS.getSetting, key),
  setSetting: (key, value) => ipcRenderer.invoke(CHANNELS.setSetting, key, value),
}

contextBridge.exposeInMainWorld('api', api)
