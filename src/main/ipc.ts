import { app, BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import { createLegalityChecker } from '../core/legality'
import {
  CHANNELS,
  SETTING_KEYS,
  type AppStatus,
  type CardMatch,
  type CardStatus,
} from '../shared/api'
import { createCardUpdater, type CardUpdater } from './cards/update'
import { findCardsByName, getCardCounts, getLegalityData } from './db/cardQueries'
import { getDatabaseInfo, type Databases } from './db/databases'
import { getSetting, setSetting } from './db/settings'
import { getFormat } from './formats'

const settingKey = z.enum(SETTING_KEYS)
const settingValue = z.string().max(10_000)
const cardName = z.string().max(200)

export function registerIpc(databases: Databases): { updater: CardUpdater } {
  const updater = createCardUpdater(databases.cards, (progress) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send(CHANNELS.updateProgress, progress)
    }
  })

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
  ipcMain.handle(CHANNELS.findCards, (_event, name: unknown): CardMatch[] => {
    const found = findCardsByName(databases.cards, cardName.parse(name))
    const { cards, sets } = getLegalityData(databases.cards)
    const check = createLegalityChecker(getFormat('standard'), today(), cards, sets)
    return found.map((card) => ({
      id: card.id,
      name: card.name,
      setName: card.setName,
      number: card.number,
      mark: card.mark,
      legality: check(card),
    }))
  })
  return { updater }
}

/** The date on this PC's calendar, as YYYY-MM-DD. */
function today(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
