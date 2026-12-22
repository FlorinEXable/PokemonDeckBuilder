import { app, BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import {
  CHANNELS,
  SETTING_KEYS,
  type AppStatus,
  type CardStatus,
  type PictureStatus,
  type UpdateResult,
} from '../shared/api'
import { compareDecks } from '../core/rotation'
import { SORTS, type CardQuery } from '../shared/browse'
import { MAX_COPIES, MAX_DECK_NAME } from '../shared/decks'
import type { RuleChange } from '../shared/legality'
import { createCardBrowser } from './cards/browse'
import type { ImageStore } from './cards/images'
import { createPictureDownloader } from './cards/pictureDownload'
import { createCardUpdater } from './cards/update'
import { getFilterOptions } from './db/browseQueries'
import { getCardCounts, getCardIds, getCardVersions } from './db/cardQueries'
import { getDatabaseInfo, type Databases } from './db/databases'
import { createDeck, deleteVersion, listVersions, renameDeck, saveVersion } from './db/decks'
import { getSetting, setSetting } from './db/settings'
import { createDeckStore } from './decks'
import { createFormatRules } from './formatRules'
import { getFormat } from './formats'
import { chooseImageFolder } from './imageFolder'

const settingKey = z.enum(SETTING_KEYS)
const settingValue = z.string().max(10_000)
const choices = z.array(z.string().max(100)).max(200)
const hp = z.number().int().nullable()
const cardQuery: z.ZodType<CardQuery> = z.strictObject({
  text: z.string().max(200),
  searchCardText: z.boolean(),
  sort: z.enum(SORTS),
  legality: z.array(z.enum(['legal', 'not-yet-legal', 'not-legal'])).max(3),
  sets: choices,
  kinds: choices,
  types: choices,
  stages: choices,
  marks: choices,
  rarities: choices,
  weaknesses: choices,
  tags: choices,
  retreats: z.array(z.number().int()).max(20),
  hpMin: hp,
  hpMax: hp,
  pokemon: z.string().max(100).nullable(),
})
const cardId = z.string().max(100)
const deckId = z.number().int().positive()
const versionId = z.number().int().positive()
/** Also for versions. */
const deckName = z.string().trim().min(1).max(MAX_DECK_NAME)
const ruleDate = z.iso.date()
const ruleChange: z.ZodType<RuleChange> = z.strictObject({
  from: ruleDate,
  marks: z
    .array(z.string().regex(/^[A-Z]$/))
    .min(1)
    .max(26),
})
const copies = z.number().int().min(-MAX_COPIES).max(MAX_COPIES)

/** Returns a function that stops the running downloads. */
export function registerIpc(databases: Databases, images: ImageStore): () => void {
  const updater = createCardUpdater(databases.cards, sendTo(CHANNELS.updateProgress))
  const pictures = createPictureDownloader(
    images,
    () => getCardIds(databases.cards),
    sendTo(CHANNELS.pictureProgress),
  )

  ipcMain.handle(CHANNELS.getStatus, (): AppStatus => ({
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    dataFolder: app.getPath('userData'),
    ...getDatabaseInfo(databases),
  }))
  ipcMain.handle(CHANNELS.getSetting, (_event, key: unknown) =>
    getSetting(databases.user, settingKey.parse(key)),
  )
  ipcMain.handle(CHANNELS.setSetting, (_event, key: unknown, value: unknown) =>
    setSetting(databases.user, settingKey.parse(key), settingValue.parse(value)),
  )
  ipcMain.handle(CHANNELS.getCardStatus, (): CardStatus => ({
    ...getCardCounts(databases.cards),
    updating: updater.isRunning(),
  }))
  ipcMain.handle(CHANNELS.cancelUpdate, () => updater.cancel())
  const rules = createFormatRules(databases.user, getFormat('standard'), today)
  const browser = createCardBrowser(databases.cards, rules.getFormat, today)
  ipcMain.handle(CHANNELS.searchCards, (_event, query: unknown) =>
    browser.search(cardQuery.parse(query)),
  )
  ipcMain.handle(CHANNELS.getCard, (_event, id: unknown) => browser.getDetails(cardId.parse(id)))
  ipcMain.handle(CHANNELS.getCatalog, () => browser.getCatalog())
  ipcMain.handle(CHANNELS.getFilterOptions, () => getFilterOptions(databases.cards))
  const decks = createDeckStore(databases.user, browser.listForDeck, browser.getComingRules)
  ipcMain.handle(CHANNELS.updateCards, async (): Promise<UpdateResult> => {
    const before = decks.takeSnapshot(getCardVersions(databases.cards))
    const result = await updater.run()
    if (result.status !== 'done') return result
    if (result.summary.first) return { ...result, decks: [] }
    const after = decks.takeSnapshot(getCardVersions(databases.cards))
    return { ...result, decks: compareDecks(before, after) }
  })
  ipcMain.handle(CHANNELS.getFormatRules, () =>
    rules.describe(getFilterOptions(databases.cards).marks),
  )
  ipcMain.handle(CHANNELS.previewRuleChange, (_event, change: unknown) => {
    const wanted = ruleChange.parse(change)
    // A change in the past matters for today.
    const date = wanted.from > today() ? wanted.from : today()
    return decks.preview(browser.checkWith(rules.getFormatWith(wanted), date))
  })
  ipcMain.handle(CHANNELS.saveRuleChange, (_event, change: unknown) =>
    rules.save(ruleChange.parse(change)),
  )
  ipcMain.handle(CHANNELS.deleteRuleChange, (_event, from: unknown) =>
    rules.remove(ruleDate.parse(from)),
  )
  ipcMain.handle(CHANNELS.listDecks, () => decks.list())
  ipcMain.handle(CHANNELS.getDeck, (_event, id: unknown) => decks.get(deckId.parse(id)))
  ipcMain.handle(CHANNELS.createDeck, (_event, name: unknown) =>
    createDeck(databases.user, deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.copyDeck, (_event, id: unknown) => decks.copy(deckId.parse(id)))
  ipcMain.handle(CHANNELS.renameDeck, (_event, id: unknown, name: unknown) =>
    renameDeck(databases.user, deckId.parse(id), deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.deleteDeck, (_event, id: unknown) => decks.remove(deckId.parse(id)))
  ipcMain.handle(CHANNELS.changeDeckCard, (_event, id: unknown, card: unknown, change: unknown) =>
    decks.changeCard(deckId.parse(id), cardId.parse(card), copies.parse(change)),
  )
  ipcMain.handle(CHANNELS.swapDeckCard, (_event, id: unknown, card: unknown, other: unknown) =>
    decks.swapCard(deckId.parse(id), cardId.parse(card), cardId.parse(other)),
  )
  ipcMain.handle(CHANNELS.undoDeck, (_event, id: unknown) => decks.undo(deckId.parse(id)))
  ipcMain.handle(CHANNELS.listDeckVersions, (_event, id: unknown) =>
    listVersions(databases.user, deckId.parse(id)),
  )
  ipcMain.handle(CHANNELS.saveDeckVersion, (_event, id: unknown, name: unknown) =>
    saveVersion(databases.user, deckId.parse(id), deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.restoreDeckVersion, (_event, id: unknown, version: unknown) =>
    decks.restore(deckId.parse(id), versionId.parse(version)),
  )
  ipcMain.handle(CHANNELS.deleteDeckVersion, (_event, version: unknown) =>
    deleteVersion(databases.user, versionId.parse(version)),
  )
  ipcMain.handle(CHANNELS.getPictureStatus, (): PictureStatus => ({
    folder: images.getFolder(),
    downloading: pictures.isRunning(),
  }))
  ipcMain.handle(CHANNELS.chooseImageFolder, (event) =>
    chooseImageFolder(BrowserWindow.fromWebContents(event.sender)!, images, databases.user),
  )
  ipcMain.handle(CHANNELS.downloadPictures, () => pictures.run())
  ipcMain.handle(CHANNELS.cancelPictures, () => pictures.cancel())
  return () => {
    updater.cancel()
    pictures.cancel()
  }
}

/** Reports to the interface. */
const sendTo = (channel: string) => (value: unknown) => {
  for (const window of BrowserWindow.getAllWindows()) window.webContents.send(channel, value)
}

/** The date on this PC's calendar, as YYYY-MM-DD. */
function today(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
