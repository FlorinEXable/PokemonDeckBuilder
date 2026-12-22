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
  /** Why it cannot be played yet. Empty when it follows every rule. */
  problems: DeckProblem[]
  /** Whether there is a change of its cards to undo. */
  canUndo: boolean
}

export interface DeckProblem {
  rule: 'size' | 'basic-pokemon' | 'same-name' | 'ace-spec' | 'legality'
  message: string
  /** The cards that cause it, if it is about certain cards. */
  cardIds: string[]
}

/** A saved snapshot of the cards in a deck. */
export interface DeckVersion {
  id: number
  name: string
  /** How many cards it holds. */
  cards: number
  /** ISO date and time. */
  createdAt: string
}

/** What a deck needs to know about a stored card. */
export interface DeckCardInfo extends CardListItem {
  /** See Card. */
  stage: string | null
  tags: string[]
  /** Whether the same card exists in another printing. */
  hasOtherPrintings: boolean
}

export interface DeckCard extends DeckCardInfo {
  count: number
  /** No longer in the card data. Its name, set and number are the ones saved with the deck. */
  missing: boolean
}
