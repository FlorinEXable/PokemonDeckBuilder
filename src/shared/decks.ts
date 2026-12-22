import type { CardListItem } from './browse'

export const MAX_DECK_NAME = 100
/** Copies of one printing. More than a whole deck is never useful. */
export const MAX_COPIES = 60

export interface DeckSummary {
  id: number
  name: string
  /** How many cards it holds. */
  cards: number
  /** ISO date and time. */
  updatedAt: string
}

export interface Deck {
  id: number
  name: string
  /** One entry per printing. */
  cards: DeckCard[]
}

export interface DeckCard extends CardListItem {
  count: number
  /** No longer in the card data. Its name, set and number are the ones saved with the deck. */
  missing: boolean
}
