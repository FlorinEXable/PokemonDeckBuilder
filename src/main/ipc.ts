import { app, BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import {
  CHANNELS,
  MAX_CARDS_AT_ONCE,
  SETTING_KEYS,
  type AppStatus,
  type CardStatus,
  type PictureStatus,
  type UpdateResult,
} from '../shared/api'
import { formatDeckText, matchDeckText } from '../core/deckText'
import { compareDecks } from '../core/rotation'
import { OWNED_CHOICES, SORTS, type CardQuery } from '../shared/browse'
import { MAX_OWNED } from '../shared/collection'
import { MAX_COPIES, MAX_DECK_NAME } from '../shared/decks'
import { MAX_DECK_TEXT, type ImportCard } from '../shared/deckText'
import type { RuleChange } from '../shared/legality'
import {
  GAME_RESULTS,
  MAX_GAME_NOTE,
  MAX_MATCHUP_TEXT,
  type MatchupText,
  type NewGame,
} from '../shared/matchups'
import type { PriceStatus } from '../shared/prices'
import { MAX_BANLIST } from '../shared/ruleSets'
import { boardState, createBoardStore } from './boards'
import { createCardBrowser } from './cards/browse'
import type { ImageStore } from './cards/images'
import { createPictureDownloader } from './cards/pictureDownload'
import { createPriceDownloader } from './cards/priceDownload'
import { createCardUpdater } from './cards/update'
import { createCollectionStore } from './collection'
import { deleteBoard, listBoards, renameBoard } from './db/boards'
import { getFilterOptions, getVariants } from './db/browseQueries'
import { getCard, getCardCounts, getCardIds, getCardVersions } from './db/cardQueries'
import { getDatabaseInfo, type Databases } from './db/databases'
import { createDeck, deleteVersion, listVersions, renameDeck, saveVersion } from './db/decks'
import {
  addGame,
  createOpponent,
  deleteGame,
  deleteOpponent,
  renameOpponent,
  saveMatchupText,
  updateGame,
} from './db/matchups'
import { getPriceCounts } from './db/prices'
import {
  chooseRuleSet,
  createRuleSet,
  deleteRuleSet,
  listRuleSets,
  updateRuleSet,
} from './db/ruleSets'
import { getSetting, setSetting } from './db/settings'
import { createDeckStore } from './decks'
import { createFormatRules } from './formatRules'
import { getFormat } from './formats'
import { chooseImageFolder } from './imageFolder'
import { createMatchupStore } from './matchups'
import { createPriceStore } from './prices'
import { createRuleSets } from './ruleSets'

const settingKey = z.enum(SETTING_KEYS)
const settingValue = z.string().max(10_000)
const choices = z.array(z.string().max(100)).max(200)
const hp = z.number().int().nullable()
const cardQuery: z.ZodType<CardQuery> = z.strictObject({
  text: z.string().max(200),
  searchCardText: z.boolean(),
  sort: z.enum(SORTS),
  legality: z.array(z.enum(['legal', 'not-yet-legal', 'not-legal'])).max(3),
  owned: z.array(z.enum(OWNED_CHOICES)).max(OWNED_CHOICES.length),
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
const cardIds = z.array(cardId).max(MAX_CARDS_AT_ONCE)
const deckId = z.number().int().positive()
const versionId = z.number().int().positive()
const opponentId = z.number().int().positive()
const gameId = z.number().int().positive()
const boardId = z.number().int().positive()
const ruleSetId = z.number().int().positive()
const banlist = z.string().max(MAX_BANLIST)
/** Also for versions, opposing decks, boards and tournament rules. */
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
const variantName = z.string().min(1).max(100)
const ownedChange = z.number().int().min(-MAX_OWNED).max(MAX_OWNED)
const deckText = z.string().max(MAX_DECK_TEXT)
const cardList = z
  .array(z.strictObject({ id: cardId, count: z.number().int().min(1).max(MAX_COPIES) }))
  .max(MAX_DECK_TEXT)
const importCards: z.ZodType<ImportCard[]> = cardList.min(1)
const matchupText: z.ZodType<MatchupText> = z.strictObject({
  plan: z.string().max(MAX_MATCHUP_TEXT),
  notes: z.string().max(MAX_MATCHUP_TEXT),
})
const newGame: z.ZodType<NewGame> = z.strictObject({
  result: z.enum(GAME_RESULTS),
  playedOn: z.iso.date(),
  wentFirst: z.boolean().nullable(),
  note: z.string().trim().max(MAX_GAME_NOTE),
})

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
  const ruleSets = createRuleSets(databases)
  const rules = createFormatRules(databases.user, getFormat('standard'), today, ruleSets.apply)
  const browser = createCardBrowser(databases.cards, rules.getFormat, today, () =>
    collection.getOwnedIds(),
  )
  ipcMain.handle(CHANNELS.searchCards, (_event, query: unknown) =>
    browser.search(cardQuery.parse(query)),
  )
  ipcMain.handle(CHANNELS.searchGroups, (_event, query: unknown) =>
    browser.searchGroups(cardQuery.parse(query)),
  )
  ipcMain.handle(CHANNELS.getCard, (_event, id: unknown) => browser.getDetails(cardId.parse(id)))
  ipcMain.handle(CHANNELS.getCards, (_event, ids: unknown) =>
    cardIds.parse(ids).flatMap((id) => getCard(databases.cards, id)?.card ?? []),
  )
  ipcMain.handle(CHANNELS.getCatalog, () => browser.getCatalog())
  ipcMain.handle(CHANNELS.getFilterOptions, () => getFilterOptions(databases.cards))
  const decks = createDeckStore(databases.user, browser.listForDeck, browser.getComingRules)
  ipcMain.handle(CHANNELS.updateCards, async (): Promise<UpdateResult> => {
    // The same rules and date for both, so that only the update makes a difference.
    const format = rules.getFormat()
    const date = today()
    const takeSnapshot = () =>
      decks.takeSnapshot(getCardVersions(databases.cards), browser.checkWith(format, date))
    const before = takeSnapshot()
    const result = await updater.run()
    if (result.status !== 'done') return result
    if (result.summary.first) return { ...result, decks: [] }
    return { ...result, decks: compareDecks(before, takeSnapshot()) }
  })
  ipcMain.handle(CHANNELS.getFormatRules, () =>
    rules.describe(getFilterOptions(databases.cards).marks),
  )
  ipcMain.handle(CHANNELS.previewRuleChange, (_event, change: unknown) => {
    const { format, date } = rules.tryChange(ruleChange.parse(change))
    return decks.preview(browser.checkWith(format, date))
  })
  ipcMain.handle(CHANNELS.saveRuleChange, (_event, change: unknown) =>
    rules.save(ruleChange.parse(change)),
  )
  ipcMain.handle(CHANNELS.deleteRuleChange, (_event, from: unknown) =>
    rules.remove(ruleDate.parse(from)),
  )
  ipcMain.handle(CHANNELS.listRuleSets, () => listRuleSets(databases.user))
  ipcMain.handle(CHANNELS.previewBanlist, (_event, text: unknown) =>
    ruleSets.preview(banlist.parse(text), browser.checkWith(rules.getOfficial(), today())),
  )
  ipcMain.handle(CHANNELS.createRuleSet, (_event, name: unknown, text: unknown) =>
    createRuleSet(databases.user, deckName.parse(name), banlist.parse(text)),
  )
  ipcMain.handle(CHANNELS.updateRuleSet, (_event, id: unknown, name: unknown, text: unknown) =>
    updateRuleSet(databases.user, ruleSetId.parse(id), deckName.parse(name), banlist.parse(text)),
  )
  ipcMain.handle(CHANNELS.deleteRuleSet, (_event, id: unknown) =>
    deleteRuleSet(databases.user, ruleSetId.parse(id)),
  )
  ipcMain.handle(CHANNELS.chooseRuleSet, (_event, id: unknown) =>
    chooseRuleSet(databases.user, ruleSetId.nullable().parse(id)),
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
  ipcMain.handle(CHANNELS.previewImport, (_event, text: unknown) =>
    matchDeckText(deckText.parse(text), browser.listPrintings()),
  )
  ipcMain.handle(CHANNELS.importDeck, (_event, name: unknown, cards: unknown) =>
    decks.importCards(deckName.parse(name), importCards.parse(cards)),
  )
  ipcMain.handle(CHANNELS.exportDeck, (_event, id: unknown) => {
    const deck = decks.get(deckId.parse(id))
    if (!deck) throw new Error('This deck no longer exists.')
    return formatDeckText(deck.cards, browser.listPrintings())
  })
  const prices = createPriceStore(databases.cards, {
    list: browser.list,
    getVariants: (id) => getCard(databases.cards, id)?.card.variants ?? [],
    getCardGroups: browser.getCardGroups,
  })
  const collection = createCollectionStore(
    databases.user,
    {
      list: browser.list,
      getVariants: () => getVariants(databases.cards),
      getCardGroups: browser.getCardGroups,
      listPrintings: browser.listPrintings,
      getPrice: prices.getNeeds,
    },
    decks.listCardLists,
  )
  ipcMain.handle(CHANNELS.getCollection, () => collection.get())
  ipcMain.handle(CHANNELS.changeOwned, (_event, card: unknown, variant: unknown, change: unknown) =>
    collection.change(cardId.parse(card), variantName.parse(variant), ownedChange.parse(change)),
  )
  ipcMain.handle(CHANNELS.getDeckNeeds, (_event, id: unknown) =>
    collection.getNeeds(deckId.parse(id)),
  )
  const matchups = createMatchupStore(databases.user, browser.listForDeck)
  ipcMain.handle(CHANNELS.listOpponents, () => matchups.opponents())
  ipcMain.handle(CHANNELS.createOpponent, (_event, name: unknown) =>
    createOpponent(databases.user, deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.renameOpponent, (_event, id: unknown, name: unknown) =>
    renameOpponent(databases.user, opponentId.parse(id), deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.deleteOpponent, (_event, id: unknown) =>
    deleteOpponent(databases.user, opponentId.parse(id)),
  )
  ipcMain.handle(CHANNELS.setOpponentCards, (_event, id: unknown, cards: unknown) =>
    matchups.setCards(opponentId.parse(id), cardList.parse(cards)),
  )
  ipcMain.handle(CHANNELS.listMatchups, (_event, deck: unknown) =>
    matchups.list(deckId.parse(deck)),
  )
  ipcMain.handle(CHANNELS.getMatchup, (_event, deck: unknown, opponent: unknown) =>
    matchups.get(deckId.parse(deck), opponentId.parse(opponent)),
  )
  ipcMain.handle(
    CHANNELS.saveMatchupText,
    (_event, deck: unknown, opponent: unknown, text: unknown) =>
      saveMatchupText(
        databases.user,
        deckId.parse(deck),
        opponentId.parse(opponent),
        matchupText.parse(text),
      ),
  )
  ipcMain.handle(CHANNELS.addGame, (_event, deck: unknown, opponent: unknown, game: unknown) =>
    addGame(databases.user, deckId.parse(deck), opponentId.parse(opponent), newGame.parse(game)),
  )
  ipcMain.handle(CHANNELS.updateGame, (_event, id: unknown, game: unknown) =>
    updateGame(databases.user, gameId.parse(id), newGame.parse(game)),
  )
  ipcMain.handle(CHANNELS.deleteGame, (_event, id: unknown) =>
    deleteGame(databases.user, gameId.parse(id)),
  )
  const boards = createBoardStore(databases.user)
  ipcMain.handle(CHANNELS.listBoards, () => listBoards(databases.user))
  ipcMain.handle(CHANNELS.getBoard, (_event, id: unknown) => boards.get(boardId.parse(id)))
  ipcMain.handle(CHANNELS.createBoard, (_event, name: unknown, board: unknown) =>
    boards.create(deckName.parse(name), boardState.parse(board)),
  )
  ipcMain.handle(CHANNELS.saveBoard, (_event, id: unknown, board: unknown) =>
    boards.save(boardId.parse(id), boardState.parse(board)),
  )
  ipcMain.handle(CHANNELS.copyBoard, (_event, id: unknown) => boards.copy(boardId.parse(id)))
  ipcMain.handle(CHANNELS.renameBoard, (_event, id: unknown, name: unknown) =>
    renameBoard(databases.user, boardId.parse(id), deckName.parse(name)),
  )
  ipcMain.handle(CHANNELS.deleteBoard, (_event, id: unknown) =>
    deleteBoard(databases.user, boardId.parse(id)),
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
  const priceDownload = createPriceDownloader(databases.cards, sendTo(CHANNELS.priceProgress))
  ipcMain.handle(CHANNELS.getPriceStatus, (): PriceStatus => ({
    ...getPriceCounts(databases.cards),
    downloading: priceDownload.isRunning(),
  }))
  ipcMain.handle(CHANNELS.downloadPrices, () => priceDownload.run())
  ipcMain.handle(CHANNELS.cancelPrices, () => priceDownload.cancel())
  ipcMain.handle(CHANNELS.getCardPrices, (_event, id: unknown) => prices.getCard(cardId.parse(id)))
  ipcMain.handle(CHANNELS.getDeckPrice, (_event, id: unknown) => {
    const deck = decks.get(deckId.parse(id))
    return deck && prices.getDeck(deck.cards)
  })
  return () => {
    updater.cancel()
    pictures.cancel()
    priceDownload.cancel()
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
