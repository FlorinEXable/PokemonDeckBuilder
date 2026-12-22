/** The complete list of actions the interface can ask the main process to do. */
export interface AppApi {
  getStatus(): Promise<AppStatus>
  getSetting(key: SettingKey): Promise<string | null>
  setSetting(key: SettingKey, value: string): Promise<void>
}

export interface AppStatus {
  appVersion: string
  electronVersion: string
  sqliteVersion: string
  cardsDbVersion: number
  userDbVersion: number
  dataFolder: string
}

export const SETTING_KEYS = ['testValue'] as const
export type SettingKey = (typeof SETTING_KEYS)[number]

export const CHANNELS = {
  getStatus: 'app:get-status',
  getSetting: 'settings:get',
  setSetting: 'settings:set',
} as const
