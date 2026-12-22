import { app, BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import {
  CHANNELS,
  SETTING_KEYS,
  type AppStatus,
  type CardStatus,
  type PictureStatus,
} from '../shared/api'
import { SORTS, type CardQuery } from '../shared/browse'
import { createCardBrowser } from './cards/browse'
import type { ImageStore } from './cards/images'
import { createPictureDownloader } from './cards/pictureDownload'
import { createCardUpdater } from './cards/update'
import { getFilterOptions } from './db/browseQueries'
import { getCardCounts, getCardIds } from './db/cardQueries'
import { getDatabaseInfo, type Databases } from './db/databases'
import { getSetting, setSetting } from './db/settings'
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
  ipcMain.handle(CHANNELS.updateCards, () => updater.run())
  ipcMain.handle(CHANNELS.cancelUpdate, () => updater.cancel())
  const browser = createCardBrowser(databases.cards, getFormat('standard'), today)
  ipcMain.handle(CHANNELS.searchCards, (_event, query: unknown) =>
    browser.search(cardQuery.parse(query)),
  )
  ipcMain.handle(CHANNELS.getCard, (_event, id: unknown) => browser.getDetails(cardId.parse(id)))
  ipcMain.handle(CHANNELS.getCatalog, () => browser.getCatalog())
  ipcMain.handle(CHANNELS.getFilterOptions, () => getFilterOptions(databases.cards))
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
