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
  getFormatRules: () => ipcRenderer.invoke(CHANNELS.getFormatRules),
  previewRuleChange: (change) => ipcRenderer.invoke(CHANNELS.previewRuleChange, change),
  saveRuleChange: (change) => ipcRenderer.invoke(CHANNELS.saveRuleChange, change),
  deleteRuleChange: (from) => ipcRenderer.invoke(CHANNELS.deleteRuleChange, from),
  listDecks: () => ipcRenderer.invoke(CHANNELS.listDecks),
  getDeck: (id) => ipcRenderer.invoke(CHANNELS.getDeck, id),
  createDeck: (name) => ipcRenderer.invoke(CHANNELS.createDeck, name),
  copyDeck: (id) => ipcRenderer.invoke(CHANNELS.copyDeck, id),
  renameDeck: (id, name) => ipcRenderer.invoke(CHANNELS.renameDeck, id, name),
  deleteDeck: (id) => ipcRenderer.invoke(CHANNELS.deleteDeck, id),
  changeDeckCard: (id, cardId, change) =>
    ipcRenderer.invoke(CHANNELS.changeDeckCard, id, cardId, change),
  swapDeckCard: (id, cardId, newCardId) =>
    ipcRenderer.invoke(CHANNELS.swapDeckCard, id, cardId, newCardId),
  undoDeck: (id) => ipcRenderer.invoke(CHANNELS.undoDeck, id),
  listDeckVersions: (id) => ipcRenderer.invoke(CHANNELS.listDeckVersions, id),
  saveDeckVersion: (id, name) => ipcRenderer.invoke(CHANNELS.saveDeckVersion, id, name),
  restoreDeckVersion: (id, versionId) =>
    ipcRenderer.invoke(CHANNELS.restoreDeckVersion, id, versionId),
  deleteDeckVersion: (versionId) => ipcRenderer.invoke(CHANNELS.deleteDeckVersion, versionId),
  previewImport: (text) => ipcRenderer.invoke(CHANNELS.previewImport, text),
  importDeck: (name, cards) => ipcRenderer.invoke(CHANNELS.importDeck, name, cards),
  exportDeck: (id) => ipcRenderer.invoke(CHANNELS.exportDeck, id),
  getPictureStatus: () => ipcRenderer.invoke(CHANNELS.getPictureStatus),
  chooseImageFolder: () => ipcRenderer.invoke(CHANNELS.chooseImageFolder),
  downloadPictures: () => ipcRenderer.invoke(CHANNELS.downloadPictures),
  cancelPictures: () => ipcRenderer.invoke(CHANNELS.cancelPictures),
  onPictureProgress: (listener) => listen(CHANNELS.pictureProgress, listener),
}

contextBridge.exposeInMainWorld('api', api)
