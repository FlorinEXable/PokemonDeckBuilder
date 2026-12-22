import type { CardListItem } from '../shared/browse'
import { MAX_DECK_NAME, type Deck } from '../shared/decks'
import { changeCopies, copyDeck, getSavedDeck } from './db/decks'
import type { Databases } from './db/databases'

const COPY = ' (copy)'

/** Joins the user's decks with the current card data, which is in another database. */
export function createDeckStore(
  user: Databases['user'],
  listCards: (ids: string[]) => CardListItem[],
) {
  /** Null when the deck does not exist. */
  function get(id: number): Deck | null {
    const saved = getSavedDeck(user, id)
    if (!saved) return null
    const stored = new Map(
      listCards(saved.cards.map((card) => card.id)).map((card) => [card.id, card]),
    )
    return {
      ...saved,
      cards: saved.cards.map((card) => {
        const current = stored.get(card.id)
        if (current) return { ...current, count: card.count, missing: false }
        return {
          ...card,
          kind: '',
          mark: null,
          legality: { status: 'not-legal', reason: 'This card is no longer in the card data' },
          missing: true,
        }
      }),
    }
  }

  function copy(id: number): number {
    const name = getSavedDeck(user, id)?.name ?? ''
    return copyDeck(user, id, name.slice(0, MAX_DECK_NAME - COPY.length) + COPY)
  }

  /** Any card can be added, because unfinished and illegal decks can be saved too. */
  function changeCard(id: number, cardId: string, change: number): Deck {
    const card =
      listCards([cardId])[0] ?? getSavedDeck(user, id)?.cards.find((saved) => saved.id === cardId)
    if (!card) throw new Error('This card is not in the card data.')
    changeCopies(user, id, card, change)
    return get(id)!
  }

  return { get, copy, changeCard }
}
