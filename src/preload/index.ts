import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type AppApi, type UpdateProgress } from '../shared/api'

const api: AppApi = {
  getStatus: () => ipcRenderer.invoke(CHANNELS.getStatus),
  getSetting: (key) => ipcRenderer.invoke(CHANNELS.getSetting, key),
  setSetting: (key, value) => ipcRenderer.invoke(CHANNELS.setSetting, key, value),
  getCardStatus: () => ipcRenderer.invoke(CHANNELS.getCardStatus),
  updateCards: () => ipcRenderer.invoke(CHANNELS.updateCards),
  cancelUpdate: () => ipcRenderer.invoke(CHANNELS.cancelUpdate),
  onUpdateProgress: (listener) => {
    const handler = (_event: IpcRendererEvent, progress: UpdateProgress) => listener(progress)
    ipcRenderer.on(CHANNELS.updateProgress, handler)
    return () => ipcRenderer.off(CHANNELS.updateProgress, handler)
  },
  searchCards: (query) => ipcRenderer.invoke(CHANNELS.searchCards, query),
  getFilterOptions: () => ipcRenderer.invoke(CHANNELS.getFilterOptions),
  getImageFolder: () => ipcRenderer.invoke(CHANNELS.getImageFolder),
  chooseImageFolder: () => ipcRenderer.invoke(CHANNELS.chooseImageFolder),
}

contextBridge.exposeInMainWorld('api', api)
