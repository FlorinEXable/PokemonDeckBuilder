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
  searchGroups: (query) => ipcRenderer.invoke(CHANNELS.searchGroups, query),
  getFilterOptions: () => ipcRenderer.invoke(CHANNELS.getFilterOptions),
  getCard: (id) => ipcRenderer.invoke(CHANNELS.getCard, id),
  getCards: (ids) => ipcRenderer.invoke(CHANNELS.getCards, ids),
  getCatalog: () => ipcRenderer.invoke(CHANNELS.getCatalog),
  getFormatRules: () => ipcRenderer.invoke(CHANNELS.getFormatRules),
  previewRuleChange: (change) => ipcRenderer.invoke(CHANNELS.previewRuleChange, change),
  saveRuleChange: (change) => ipcRenderer.invoke(CHANNELS.saveRuleChange, change),
  deleteRuleChange: (from) => ipcRenderer.invoke(CHANNELS.deleteRuleChange, from),
  listRuleSets: () => ipcRenderer.invoke(CHANNELS.listRuleSets),
  previewBanlist: (banlist) => ipcRenderer.invoke(CHANNELS.previewBanlist, banlist),
  createRuleSet: (name, banlist) => ipcRenderer.invoke(CHANNELS.createRuleSet, name, banlist),
  updateRuleSet: (id, name, banlist) =>
    ipcRenderer.invoke(CHANNELS.updateRuleSet, id, name, banlist),
  deleteRuleSet: (id) => ipcRenderer.invoke(CHANNELS.deleteRuleSet, id),
  chooseRuleSet: (id) => ipcRenderer.invoke(CHANNELS.chooseRuleSet, id),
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
  getCollection: () => ipcRenderer.invoke(CHANNELS.getCollection),
  changeOwned: (cardId, variant, change) =>
    ipcRenderer.invoke(CHANNELS.changeOwned, cardId, variant, change),
  getDeckNeeds: (id) => ipcRenderer.invoke(CHANNELS.getDeckNeeds, id),
  listOpponents: () => ipcRenderer.invoke(CHANNELS.listOpponents),
  createOpponent: (name) => ipcRenderer.invoke(CHANNELS.createOpponent, name),
  renameOpponent: (id, name) => ipcRenderer.invoke(CHANNELS.renameOpponent, id, name),
  deleteOpponent: (id) => ipcRenderer.invoke(CHANNELS.deleteOpponent, id),
  setOpponentCards: (id, cards) => ipcRenderer.invoke(CHANNELS.setOpponentCards, id, cards),
  listMatchups: (deckId) => ipcRenderer.invoke(CHANNELS.listMatchups, deckId),
  getMatchup: (deckId, opponentId) => ipcRenderer.invoke(CHANNELS.getMatchup, deckId, opponentId),
  saveMatchupText: (deckId, opponentId, text) =>
    ipcRenderer.invoke(CHANNELS.saveMatchupText, deckId, opponentId, text),
  addGame: (deckId, opponentId, game) =>
    ipcRenderer.invoke(CHANNELS.addGame, deckId, opponentId, game),
  updateGame: (id, game) => ipcRenderer.invoke(CHANNELS.updateGame, id, game),
  deleteGame: (id) => ipcRenderer.invoke(CHANNELS.deleteGame, id),
  listBoards: () => ipcRenderer.invoke(CHANNELS.listBoards),
  getBoard: (id) => ipcRenderer.invoke(CHANNELS.getBoard, id),
  createBoard: (name, board) => ipcRenderer.invoke(CHANNELS.createBoard, name, board),
  saveBoard: (id, board) => ipcRenderer.invoke(CHANNELS.saveBoard, id, board),
  copyBoard: (id) => ipcRenderer.invoke(CHANNELS.copyBoard, id),
  renameBoard: (id, name) => ipcRenderer.invoke(CHANNELS.renameBoard, id, name),
  deleteBoard: (id) => ipcRenderer.invoke(CHANNELS.deleteBoard, id),
  getPictureStatus: () => ipcRenderer.invoke(CHANNELS.getPictureStatus),
  chooseImageFolder: () => ipcRenderer.invoke(CHANNELS.chooseImageFolder),
  downloadPictures: () => ipcRenderer.invoke(CHANNELS.downloadPictures),
  cancelPictures: () => ipcRenderer.invoke(CHANNELS.cancelPictures),
  onPictureProgress: (listener) => listen(CHANNELS.pictureProgress, listener),
  getPriceStatus: () => ipcRenderer.invoke(CHANNELS.getPriceStatus),
  downloadPrices: () => ipcRenderer.invoke(CHANNELS.downloadPrices),
  cancelPrices: () => ipcRenderer.invoke(CHANNELS.cancelPrices),
  onPriceProgress: (listener) => listen(CHANNELS.priceProgress, listener),
  getCardPrices: (id) => ipcRenderer.invoke(CHANNELS.getCardPrices, id),
  getDeckPrice: (id) => ipcRenderer.invoke(CHANNELS.getDeckPrice, id),
}

contextBridge.exposeInMainWorld('api', api)
