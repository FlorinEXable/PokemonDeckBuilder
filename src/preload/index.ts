import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type AppApi } from '../shared/api'

function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.off(channel, handler)
}

const api: AppApi = {
  getStatus: () => ipcRenderer.invoke(CHANNELS.getStatus),
  getSetting: (key) => ipcRenderer.invoke(CHANNELS.getSetting, key),
  setSetting: (key, value) => ipcRenderer.invoke(CHANNELS.setSetting, key, value),
  getCardStatus: () => ipcRenderer.invoke(CHANNELS.getCardStatus),
  updateCards: () => ipcRenderer.invoke(CHANNELS.updateCards),
  cancelUpdate: () => ipcRenderer.invoke(CHANNELS.cancelUpdate),
  onUpdateProgress: (listener) => listen(CHANNELS.updateProgress, listener),
  searchCards: (query) => ipcRenderer.invoke(CHANNELS.searchCards, query),
  getFilterOptions: () => ipcRenderer.invoke(CHANNELS.getFilterOptions),
  getCard: (id) => ipcRenderer.invoke(CHANNELS.getCard, id),
  getCatalog: () => ipcRenderer.invoke(CHANNELS.getCatalog),
  getPictureStatus: () => ipcRenderer.invoke(CHANNELS.getPictureStatus),
  chooseImageFolder: () => ipcRenderer.invoke(CHANNELS.chooseImageFolder),
  downloadPictures: () => ipcRenderer.invoke(CHANNELS.downloadPictures),
  cancelPictures: () => ipcRenderer.invoke(CHANNELS.cancelPictures),
  onPictureProgress: (listener) => listen(CHANNELS.pictureProgress, listener),
}

contextBridge.exposeInMainWorld('api', api)
