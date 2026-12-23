import type { Board } from '../core/board/state'
import type { BoardSummary, SavedBoard } from './boards'
import type {
  CardDetails,
  CardListItem,
  CardQuery,
  Catalog,
  FilterOptions,
  GroupedResults,
} from './browse'
import type { Card, CardIssue } from './cards'
import type { Collection, DeckNeeds, OwnedCopies } from './collection'
import type { AffectedDeck, Deck, DeckSummary, DeckUpdate, DeckVersion } from './decks'
import type { DeckExport, ImportCard, ImportPreview } from './deckText'
import type { FormatRules, RuleChange } from './legality'
import type { Matchup, MatchupSummary, MatchupText, NewGame, Opponent } from './matchups'
import type { BanEntry, RuleSet } from './ruleSets'
import type {
  DeckPrice,
  PriceDownloadResult,
  PriceProgress,
  PriceStatus,
  VariantPrice,
} from './prices'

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
  /** Every card that has a matching printing, once, in order. */
  searchGroups(query: CardQuery): Promise<GroupedResults>
  getFilterOptions(): Promise<FilterOptions>
  /** Null when the card is not stored. */
  getCard(id: string): Promise<CardDetails | null>
  /** What is stored about these cards, at most MAX_CARDS_AT_ONCE. Those not stored are left out. */
  getCards(ids: string[]): Promise<Card[]>
  getCatalog(): Promise<Catalog>
  getFormatRules(): Promise<FormatRules>
  /** The decks that would lose cards. Changes nothing. */
  previewRuleChange(change: RuleChange): Promise<AffectedDeck[]>
  /** Replaces the rules that start on the same date, if there are any. */
  saveRuleChange(change: RuleChange): Promise<void>
  /** Removes a change the user entered. */
  deleteRuleChange(from: string): Promise<void>
  /** The user's own tournament rules, by name. */
  listRuleSets(): Promise<RuleSet[]>
  /** Tells what a banlist bans. Saves nothing. */
  previewBanlist(banlist: string): Promise<BanEntry[]>
  /** Returns the id of the new rules. */
  createRuleSet(name: string, banlist: string): Promise<number>
  updateRuleSet(id: number, name: string, banlist: string): Promise<void>
  /** Returns to Standard if these rules were in use. */
  deleteRuleSet(id: number): Promise<void>
  /** Makes the whole app follow these rules. Null returns to Standard. */
  chooseRuleSet(id: number | null): Promise<void>
  /** Last changed first. */
  listDecks(): Promise<DeckSummary[]>
  /** Null when the deck does not exist. */
  getDeck(id: number): Promise<Deck | null>
  /** Returns the id of the new deck. */
  createDeck(name: string): Promise<number>
  /** Copies its plans and notes too, but no games or versions. Returns the id of the copy. */
  copyDeck(id: number): Promise<number>
  renameDeck(id: number, name: string): Promise<void>
  deleteDeck(id: number): Promise<void>
  /** Adds copies of a printing, or removes them when `change` is negative. */
  changeDeckCard(id: number, cardId: string, change: number): Promise<Deck>
  /** Replaces all copies of a printing with another printing. */
  swapDeckCard(id: number, cardId: string, newCardId: string): Promise<Deck>
  /** Takes back the last change of the cards since the app started. */
  undoDeck(id: number): Promise<Deck>
  /** Newest first. */
  listDeckVersions(id: number): Promise<DeckVersion[]>
  /** Keeps a snapshot of the cards that are in the deck now. */
  saveDeckVersion(id: number, name: string): Promise<void>
  /** Puts the cards of a version back in the deck. This can be undone. */
  restoreDeckVersion(id: number, versionId: number): Promise<Deck>
  deleteDeckVersion(versionId: number): Promise<void>
  /** Finds the cards of a deck copied from Pokémon TCG Live. Saves nothing. */
  previewImport(text: string): Promise<ImportPreview>
  /** Creates a deck with these cards. The same card may appear more than once. Returns its id. */
  importDeck(name: string, cards: ImportCard[]): Promise<number>
  /** The cards that are in the deck now, as text for Pokémon TCG Live. */
  exportDeck(id: number): Promise<DeckExport>
  getCollection(): Promise<Collection>
  /** Adds copies the user owns, or removes them when `change` is negative. Returns all owned copies. */
  changeOwned(cardId: string, variant: string, change: number): Promise<OwnedCopies[]>
  /** Compares a deck with the collection. Null when the deck does not exist. */
  getDeckNeeds(id: number): Promise<DeckNeeds | null>
  /** Every opposing deck, by name. */
  listOpponents(): Promise<Opponent[]>
  /** Returns the id of the new opposing deck. */
  createOpponent(name: string): Promise<number>
  renameOpponent(id: number, name: string): Promise<void>
  /** Also deletes its plans, notes and games with every deck of the user. */
  deleteOpponent(id: number): Promise<void>
  /** Replaces its card list. The same card may appear more than once. No cards remove the list. */
  setOpponentCards(id: number, cards: ImportCard[]): Promise<void>
  /** What a deck has against every opposing deck, by name. */
  listMatchups(deckId: number): Promise<MatchupSummary[]>
  /** Null when the opposing deck does not exist. */
  getMatchup(deckId: number, opponentId: number): Promise<Matchup | null>
  saveMatchupText(deckId: number, opponentId: number, text: MatchupText): Promise<void>
  addGame(deckId: number, opponentId: number, game: NewGame): Promise<void>
  updateGame(id: number, game: NewGame): Promise<void>
  deleteGame(id: number): Promise<void>
  /** Last changed first. */
  listBoards(): Promise<BoardSummary[]>
  /** Null when the board does not exist. Fails when it cannot be read. */
  getBoard(id: number): Promise<SavedBoard | null>
  /** Returns the id of the new board. */
  createBoard(name: string, board: Board): Promise<number>
  /** Replaces what is saved. */
  saveBoard(id: number, board: Board): Promise<void>
  /** Returns the id of the copy. */
  copyBoard(id: number): Promise<number>
  renameBoard(id: number, name: string): Promise<void>
  deleteBoard(id: number): Promise<void>
  getPictureStatus(): Promise<PictureStatus>
  /** Lets the user pick the folder for card pictures, then moves the saved ones there. */
  chooseImageFolder(): Promise<ImageFolderResult>
  /** Saves the pictures of all cards. Joins the download that is already running, if any. */
  downloadPictures(): Promise<PictureDownloadResult>
  cancelPictures(): Promise<void>
  /** Returns a function that stops listening. */
  onPictureProgress(listener: (progress: PictureProgress) => void): () => void
  getPriceStatus(): Promise<PriceStatus>
  /** Downloads prices that are not recent. Joins the download that is already running, if any. */
  downloadPrices(): Promise<PriceDownloadResult>
  cancelPrices(): Promise<void>
  /** Returns a function that stops listening. */
  onPriceProgress(listener: (progress: PriceProgress) => void): () => void
  /** Null when the prices of this card were never downloaded. */
  getCardPrices(id: string): Promise<VariantPrice[] | null>
  /** Null when the deck does not exist, and before the first download of prices. */
  getDeckPrice(id: number): Promise<DeckPrice | null>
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
  | { status: 'done'; summary: UpdateSummary; decks: DeckUpdate[] }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }

/** More than two decks can have. */
export const MAX_CARDS_AT_ONCE = 500

/** Address of a card's picture. The main process answers it from disk or downloads it. */
export const IMAGE_SCHEME = 'card-image'
export function cardImageUrl(cardId: string): string {
  return `${IMAGE_SCHEME}://card/${encodeURIComponent(cardId)}`
}

export const SETTING_KEYS = ['testValue', 'onePerCard', 'deckLayout'] as const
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
  searchGroups: 'cards:search-groups',
  getFilterOptions: 'cards:get-filter-options',
  getCard: 'cards:get',
  getCards: 'cards:get-several',
  getCatalog: 'cards:get-catalog',
  getFormatRules: 'formats:get-rules',
  previewRuleChange: 'formats:preview-change',
  saveRuleChange: 'formats:save-change',
  deleteRuleChange: 'formats:delete-change',
  listRuleSets: 'rule-sets:list',
  previewBanlist: 'rule-sets:preview-banlist',
  createRuleSet: 'rule-sets:create',
  updateRuleSet: 'rule-sets:update',
  deleteRuleSet: 'rule-sets:delete',
  chooseRuleSet: 'rule-sets:choose',
  listDecks: 'decks:list',
  getDeck: 'decks:get',
  createDeck: 'decks:create',
  copyDeck: 'decks:copy',
  renameDeck: 'decks:rename',
  deleteDeck: 'decks:delete',
  changeDeckCard: 'decks:change-card',
  swapDeckCard: 'decks:swap-card',
  undoDeck: 'decks:undo',
  listDeckVersions: 'decks:list-versions',
  saveDeckVersion: 'decks:save-version',
  restoreDeckVersion: 'decks:restore-version',
  deleteDeckVersion: 'decks:delete-version',
  previewImport: 'decks:preview-import',
  importDeck: 'decks:import',
  exportDeck: 'decks:export',
  getCollection: 'collection:get',
  changeOwned: 'collection:change',
  getDeckNeeds: 'collection:deck-needs',
  listOpponents: 'opponents:list',
  createOpponent: 'opponents:create',
  renameOpponent: 'opponents:rename',
  deleteOpponent: 'opponents:delete',
  setOpponentCards: 'opponents:set-cards',
  listMatchups: 'matchups:list',
  getMatchup: 'matchups:get',
  saveMatchupText: 'matchups:save-text',
  addGame: 'matchups:add-game',
  updateGame: 'matchups:update-game',
  deleteGame: 'matchups:delete-game',
  listBoards: 'boards:list',
  getBoard: 'boards:get',
  createBoard: 'boards:create',
  saveBoard: 'boards:save',
  copyBoard: 'boards:copy',
  renameBoard: 'boards:rename',
  deleteBoard: 'boards:delete',
  getPictureStatus: 'images:get-status',
  chooseImageFolder: 'images:choose-folder',
  downloadPictures: 'images:download-all',
  cancelPictures: 'images:cancel-download',
  pictureProgress: 'images:download-progress',
  getPriceStatus: 'prices:get-status',
  downloadPrices: 'prices:download',
  cancelPrices: 'prices:cancel-download',
  priceProgress: 'prices:download-progress',
  getCardPrices: 'prices:get-card',
  getDeckPrice: 'prices:get-deck',
} as const
