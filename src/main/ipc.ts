import { app, ipcMain } from 'electron'
import { z } from 'zod'
import { CHANNELS, SETTING_KEYS, type AppStatus } from '../shared/api'
import { getDatabaseInfo, type Databases } from './db/databases'
import { getSetting, setSetting } from './db/settings'

const settingKey = z.enum(SETTING_KEYS)
const settingValue = z.string().max(10_000)

export function registerIpc(databases: Databases): void {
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
}
