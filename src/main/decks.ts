import { checkDeck } from '../core/deckRules'
import {
  MAX_COPIES,
  MAX_DECK_NAME,
  type Deck,
  type DeckCard,
  type DeckCardInfo,
} from '../shared/decks'
import {
  changeCopies,
  copyDeck,
  deleteDeck,
  getSavedDeck,
  getVersionCards,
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
) {
  /** The cards of each deck before its last changes, oldest first. Forgotten when the app closes. */
  const history = new Map<number, SavedDeckCard[][]>()

  /** Null when the deck does not exist. */
  function get(id: number): Deck | null {
    const saved = getSavedDeck(user, id)
    if (!saved) return null
    const stored = new Map(
      listCards(saved.cards.map((card) => card.id)).map((card) => [card.id, card]),
    )
    const cards = saved.cards.map((card): DeckCard => {
      const current = stored.get(card.id)
      if (current) return { ...current, count: card.count, missing: false }
      return {
        ...card,
        kind: '',
        mark: null,
        legality: { status: 'not-legal', reason: 'No longer in the card data' },
        stage: null,
        tags: [],
        hasOtherPrintings: false,
        missing: true,
      }
    })
    return { ...saved, cards, problems: checkDeck(cards), canUndo: !!history.get(id)?.length }
  }

  function copy(id: number): number {
    const name = getSavedDeck(user, id)?.name ?? ''
    return copyDeck(user, id, name.slice(0, MAX_DECK_NAME - COPY.length) + COPY)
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
      if (count > MAX_COPIES) {
        throw new Error(`A deck can hold at most ${MAX_COPIES} copies of a printing.`)
      }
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

  return { get, copy, remove, changeCard, swapCard, restore, undo }
}

const notStored = () => new Error('This card is not in the card data.')

function isSameList(
  before: readonly Pick<SavedDeckCard, 'id' | 'count'>[],
  after: readonly Pick<SavedDeckCard, 'id' | 'count'>[],
): boolean {
  const counts = new Map(before.map((card) => [card.id, card.count]))
  return before.length === after.length && after.every((card) => counts.get(card.id) === card.count)
}
