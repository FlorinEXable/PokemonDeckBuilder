import type { CardIssue } from './cards'
import type { Legality } from './legality'

/** The complete list of actions the interface can ask the main process to do. */
export interface AppApi {
  getStatus(): Promise<AppStatus>
  getSetting(key: SettingKey): Promise<string | null>
  setSetting(key: SettingKey, value: string): Promise<void>
  getCardStatus(): Promise<CardStatus>
  /** Joins the update that is already running, if there is one. */
  updateCards(): Promise<UpdateResult>
  cancelUpdate(): Promise<void>
  /** Returns a function that stops listening. */
  onUpdateProgress(listener: (progress: UpdateProgress) => void): () => void
  /** Finds printings by the start of the words in their name, newest first. At most MAX_MATCHES. */
  findCards(name: string): Promise<CardMatch[]>
}

export interface AppStatus {
  appVersion: string
  electronVersion: string
  sqliteVersion: string
  cardsDbVersion: number
  userDbVersion: number
  dataFolder: string
}

export interface CardStatus {
  cards: number
  sets: number
  lastUpdate: UpdateSummary | null
  updating: boolean
}

export interface UpdateProgress {
  setsDone: number
  setsTotal: number
}

export interface UpdateSummary {
  /** ISO date and time. */
  finishedAt: string
  /** The first download lists no new sets or changes, because everything is new. */
  first: boolean
  newSets: string[]
  /** Names of stored sets whose release or legal date changed, which can change legality. */
  redatedSets: string[]
  added: number
  changed: number
  removed: number
  /** At most MAX_LISTED_CHANGES of the changes counted above. */
  changes: { id: string; name: string; kind: 'added' | 'changed' | 'removed' }[]
  issues: CardIssue[]
}

export const MAX_LISTED_CHANGES = 500
export const MAX_MATCHES = 100

export type UpdateResult =
  | { status: 'done'; summary: UpdateSummary }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }

export interface CardMatch {
  id: string
  name: string
  setName: string
  number: string
  mark: string | null
  legality: Legality
}

/** Address of a card's picture. The main process answers it from disk or downloads it. */
export const IMAGE_SCHEME = 'card-image'
export function cardImageUrl(cardId: string): string {
  return `${IMAGE_SCHEME}://card/${encodeURIComponent(cardId)}`
}

export const SETTING_KEYS = ['testValue'] as const
export type SettingKey = (typeof SETTING_KEYS)[number]

export const CHANNELS = {
  getStatus: 'app:get-status',
  getSetting: 'settings:get',
  setSetting: 'settings:set',
  getCardStatus: 'cards:get-status',
  updateCards: 'cards:update',
  cancelUpdate: 'cards:cancel-update',
  updateProgress: 'cards:update-progress',
  findCards: 'cards:find',
} as const
