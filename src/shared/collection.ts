import type { NeedsPrice } from './prices'

/** Copies of one variant of one printing. Far more than anyone needs of a card. */
export const MAX_OWNED = 999

/** In the order they are shown. Stored cards can have others. */
export const VARIANTS: readonly string[] = ['normal', 'holo', 'reverse']

/** Copies the user owns, with enough about the card to stay readable without the card data. */
export interface OwnedCopies {
  cardId: string
  variant: string
  count: number
  name: string
  setName: string
  setCode: string | null
  number: string
}

export interface Collection {
  owned: OwnedCopies[]
  /** The variants of every stored card, by card id. */
  variants: Record<string, string[]>
}

/** What a deck needs, compared with the collection. */
export interface DeckNeeds {
  /** One entry per card, whatever its printings. Without Basic Energy, which counts as owned. */
  cards: CardNeed[]
  /** Copies of Basic Energy in the deck. */
  basicEnergy: number
  /** Copies the user has to find. */
  missing: number
  /** The missing copies, as text for Pokémon TCG Live. Without cards that left the card data. */
  text: string
  /** What to check in the text. */
  warnings: string[]
  /** What the missing copies cost. Null before the first download of prices. */
  price: NeedsPrice | null
}

export interface CardNeed {
  name: string
  /** The printings in the deck. */
  printings: NeededPrinting[]
  needed: number
  /**
   * Copies of every printing and variant of this card. A printing that the format refuses counts only
   * for the copies of that printing in the deck.
   */
  owned: number
  missing: number
  /** Whether it left the card data, so that only this exact printing can be counted. */
  notStored: boolean
  /** Other decks that use this card. */
  otherDecks: { name: string; count: number }[]
  /** Whether there are too few copies to have all these decks built at once. */
  shared: boolean
}

export interface NeededPrinting {
  id: string
  setName: string
  setCode: string | null
  number: string
  /** Copies of it that are missing. The user may find another printing instead. */
  missing: number
}
