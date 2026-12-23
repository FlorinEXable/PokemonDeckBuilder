import type { CardVersion } from '../core/cards/compare'
import { checkDeck, describeCard } from '../core/deckRules'
import {
  findLostCards,
  findRotationWarnings,
  type CardCheck,
  type DeckSnapshot,
} from '../core/rotation'
import {
  MAX_COPIES,
  MAX_DECK_NAME,
  type AffectedDeck,
  type Deck,
  type DeckCard,
  type DeckCardInfo,
  type DeckSummary,
} from '../shared/decks'
import type { ImportCard } from '../shared/deckText'
import {
  changeCopies,
  copyDeck,
  createDeckWith,
  deleteDeck,
  getSavedDeck,
  getVersionCards,
  listDecks,
  replaceCards,
  type SavedDeckCard,
} from './db/decks'
import type { Databases } from './db/databases'

const COPY = ' (copy)'
/** Changes per deck that can be undone. */
export const MAX_UNDO = 100

/** Joins the user's decks with the current card data, which is in another database. */
export function createDeckStore(
  user: Databases['user'],
  listCards: (ids: string[]) => DeckCardInfo[],
  getComingRules: () => { from: string; check: CardCheck }[],
) {
  /** The cards of each deck before its last changes, oldest first. Forgotten when the app closes. */
  const history = new Map<number, SavedDeckCard[][]>()

  const join = (lists: SavedDeckCard[][]) => joinCards(lists, listCards)

  /** Every deck with its cards, last changed first. */
  function getAll() {
    const summaries = listDecks(user)
    const cards = join(summaries.map(({ id }) => getSavedDeck(user, id)!.cards))
    return summaries.map((summary, index) => ({ summary, cards: cards[index]! }))
  }

  function list(): DeckSummary[] {
    const coming = getComingRules()
    return getAll().map(({ summary, cards }) => ({
      ...summary,
      notLegal: cards.filter((card) => card.legality.status !== 'legal').map(describeCard),
      rotation: findRotationWarnings(cards, coming),
    }))
  }

  /** The decks that would lose cards under other rules. */
  function preview(check: CardCheck): AffectedDeck[] {
    return getAll().flatMap(({ summary: { id, name }, cards }) => {
      const lost = findLostCards(cards, check)
      return lost.length ? [{ id, name, cards: lost.map(describeCard) }] : []
    })
  }

  /** To find out what a card update changes. `versions` are the stored cards. */
  function takeSnapshot(versions: readonly CardVersion[], check: CardCheck): DeckSnapshot[] {
    const hashes = new Map(versions.map(({ id, hash }) => [id, hash]))
    return getAll().map(({ summary: { id, name }, cards }) => ({
      id,
      name,
      cards: cards.map((card) => ({
        ...card,
        legality: check(card.id) ?? card.legality,
        hash: hashes.get(card.id),
      })),
    }))
  }

  /** Null when the deck does not exist. */
  function get(id: number): Deck | null {
    const saved = getSavedDeck(user, id)
    if (!saved) return null
    const cards = join([saved.cards])[0]!
    return {
      ...saved,
      cards,
      problems: checkDeck(cards),
      rotation: findRotationWarnings(cards, getComingRules()),
      canUndo: !!history.get(id)?.length,
    }
  }

  function copy(id: number): number {
    return copyDeck(user, id, nameCopy(getSavedDeck(user, id)?.name ?? ''))
  }

  /** Creates a deck. Returns the id. */
  function importCards(name: string, cards: readonly ImportCard[]): number {
    return createDeckWith(user, name, readCardList(cards, listCards))
  }

  function remove(id: number): void {
    deleteDeck(user, id)
    // A new deck can get the same id.
    history.delete(id)
  }

  /** Changes the cards of a deck in a way that can be undone. */
  function edit(id: number, work: (before: SavedDeckCard[]) => void): Deck {
    const before = getSavedDeck(user, id)?.cards ?? []
    work(before)
    const deck = get(id)!
    if (isSameList(before, deck.cards)) return deck
    history.set(id, [...(history.get(id) ?? []), before].slice(-MAX_UNDO))
    return { ...deck, canUndo: true }
  }

  /** Any card can be added, because unfinished and illegal decks can be saved too. */
  function changeCard(id: number, cardId: string, change: number): Deck {
    return edit(id, (before) => {
      const card = listCards([cardId])[0] ?? before.find((saved) => saved.id === cardId)
      if (!card) throw notStored()
      changeCopies(user, id, card, change)
    })
  }

  /** Replaces all copies of a printing. They join the copies of the new one, if there are any. */
  function swapCard(id: number, cardId: string, newCardId: string): Deck {
    return edit(id, (before) => {
      const old = before.find((card) => card.id === cardId)
      if (!old) throw new Error('This card is no longer in the deck.')
      if (cardId === newCardId) return
      const card = listCards([newCardId])[0]
      if (!card) throw notStored()
      const count = old.count + (before.find(({ id }) => id === newCardId)?.count ?? 0)
      if (count > MAX_COPIES) throw tooMany()
      const others = before.filter((other) => other.id !== cardId && other.id !== newCardId)
      replaceCards(user, id, [...others, { ...card, count }])
    })
  }

  function restore(id: number, versionId: number): Deck {
    return edit(id, () => replaceCards(user, id, getVersionCards(user, id, versionId)))
  }

  /** Takes back the last change, if there is one. */
  function undo(id: number): Deck {
    const changes = history.get(id) ?? []
    const last = changes.at(-1)
    if (last) {
      replaceCards(user, id, last)
      history.set(id, changes.slice(0, -1))
    }
    const deck = get(id)
    if (!deck) throw new Error('This deck no longer exists.')
    return deck
  }

  /** Only what the collection needs. */
  const listCardLists = () =>
    getAll().map(({ summary: { id, name }, cards }) => ({ id, name, cards }))

  return {
    get,
    list,
    listCardLists,
    preview,
    takeSnapshot,
    copy,
    importCards,
    remove,
    changeCard,
    swapCard,
    restore,
    undo,
  }
}

/** The name for a copy of a deck or a board. */
export const nameCopy = (name: string) => name.slice(0, MAX_DECK_NAME - COPY.length) + COPY

/** Adds the current card data to lists of saved cards. */
export function joinCards(
  lists: SavedDeckCard[][],
  listCards: (ids: string[]) => DeckCardInfo[],
): DeckCard[][] {
  const ids = new Set(lists.flat().map((card) => card.id))
  const stored = new Map(listCards([...ids]).map((card) => [card.id, card]))
  return lists.map((cards) =>
    cards.map((card) => {
      const current = stored.get(card.id)
      return current ? { ...current, count: card.count, missing: false } : missingCard(card)
    }),
  )
}

/** Prepares imported cards for saving. Lines with the same printing are added up. */
export function readCardList(
  cards: readonly ImportCard[],
  listCards: (ids: string[]) => DeckCardInfo[],
): SavedDeckCard[] {
  const counts = new Map<string, number>()
  for (const { id, count } of cards) counts.set(id, (counts.get(id) ?? 0) + count)
  if ([...counts.values()].some((count) => count > MAX_COPIES)) throw tooMany()
  const stored = listCards([...counts.keys()])
  // Saving the rest would lose cards without a word.
  if (stored.length !== counts.size) throw notStored()
  return stored.map((card) => ({ ...card, count: counts.get(card.id)! }))
}

const missingCard = (card: SavedDeckCard): DeckCard => ({
  ...card,
  kind: '',
  mark: null,
  rarity: null,
  legality: { status: 'not-legal', reason: 'No longer in the card data' },
  stage: null,
  tags: [],
  evolvesFrom: [],
  attackTypes: [],
  canStart: false,
  hasOtherPrintings: false,
  missing: true,
})

const tooMany = () => new Error(`A deck can hold at most ${MAX_COPIES} copies of a printing.`)
const notStored = () => new Error('This card is not in the card data.')

function isSameList(
  before: readonly Pick<SavedDeckCard, 'id' | 'count'>[],
  after: readonly Pick<SavedDeckCard, 'id' | 'count'>[],
): boolean {
  const counts = new Map(before.map((card) => [card.id, card.count]))
  return before.length === after.length && after.every((card) => counts.get(card.id) === card.count)
}
