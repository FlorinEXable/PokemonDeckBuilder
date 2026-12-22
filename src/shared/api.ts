import type { CardDetails, CardListItem, CardQuery, Catalog, FilterOptions } from './browse'
import type { CardIssue } from './cards'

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
  /** Every printing that matches, in order. */
  searchCards(query: CardQuery): Promise<CardListItem[]>
  getFilterOptions(): Promise<FilterOptions>
  /** Null when the card is not stored. */
  getCard(id: string): Promise<CardDetails | null>
  getCatalog(): Promise<Catalog>
  getPictureStatus(): Promise<PictureStatus>
  /** Lets the user pick the folder for card pictures, then moves the saved ones there. */
  chooseImageFolder(): Promise<ImageFolderResult>
  /** Saves the pictures of all cards. Joins the download that is already running, if any. */
  downloadPictures(): Promise<PictureDownloadResult>
  cancelPictures(): Promise<void>
  /** Returns a function that stops listening. */
  onPictureProgress(listener: (progress: PictureProgress) => void): () => void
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

export interface PictureStatus {
  folder: string
  downloading: boolean
}

export interface PictureProgress {
  /** Cards that are finished, including those that already had a picture. */
  done: number
  total: number
}

export type PictureDownloadResult =
  | {
      status: 'done'
      /** New pictures. */
      saved: number
      /** Cards without a picture in any source. */
      missing: number
      failed: number
    }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }

export interface ImageFolderResult {
  /** The folder in use now, also when the user cancelled. */
  folder: string
  /** Something to tell the user. */
  problem: string | null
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

export type UpdateResult =
  | { status: 'done'; summary: UpdateSummary }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }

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
  searchCards: 'cards:search',
  getFilterOptions: 'cards:get-filter-options',
  getCard: 'cards:get',
  getCatalog: 'cards:get-catalog',
  getPictureStatus: 'images:get-status',
  chooseImageFolder: 'images:choose-folder',
  downloadPictures: 'images:download-all',
  cancelPictures: 'images:cancel-download',
  pictureProgress: 'images:download-progress',
} as const
