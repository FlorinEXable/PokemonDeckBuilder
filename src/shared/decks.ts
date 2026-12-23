import type { CardListItem } from './browse'

export const MAX_DECK_NAME = 100
/** Copies of one printing. More than a whole deck is never useful. */
export const MAX_COPIES = 60

export interface DeckSummary {
  id: number
  name: string
  /** How many cards it holds. */
  cards: number
  /** ISO date and time. A new deck can get the id of a deleted one, but not its date. */
  createdAt: string
  /** ISO date and time. */
  updatedAt: string
  /** Recorded games, which are deleted with the deck. */
  games: number
  /** Matchups with a plan or notes, which are deleted with the deck. */
  plans: number
  /** Descriptions of the cards that are not legal now. */
  notLegal: string[]
  /** See Deck. */
  rotation: RotationWarning[]
}

/** Cards of a deck that a coming rule change makes illegal. */
export interface RotationWarning {
  /** The date of the change, as YYYY-MM-DD. */
  from: string
  /** Descriptions of the cards. */
  cards: string[]
}

/** A deck that would lose cards under other rules. */
export interface AffectedDeck {
  id: number
  name: string
  /** Descriptions of the cards it would lose. */
  cards: string[]
}

/** What a card update changed in a deck. */
export interface DeckUpdate {
  id: number
  name: string
  /** One sentence per card. */
  changes: string[]
}

export interface Deck {
  id: number
  name: string
  /** See DeckSummary. */
  createdAt: string
  /** One entry per printing. */
  cards: DeckCard[]
  /** Why it cannot be played yet. Empty when it follows every rule. */
  problems: DeckProblem[]
  /** What coming rule changes take from it, first change first. */
  rotation: RotationWarning[]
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
  /**
   * The names it evolves from, from first to last. A step has several names when cards with the same
   * name evolve from different ones. Empty when it does not evolve from anything.
   */
  evolvesFrom: string[][]
  /** The types in its attack costs, without Colorless, which any Energy can pay. */
  attackTypes: string[]
  /** Whether its text lets it start in the Active Spot, although it is not a Basic Pokémon. */
  canStart: boolean
  /** Whether the same card exists in another printing. */
  hasOtherPrintings: boolean
}

export interface DeckCard extends DeckCardInfo {
  count: number
  /** No longer in the card data. Its name, set and number are the ones saved with the deck. */
  missing: boolean
}
