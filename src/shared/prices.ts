/** In whole cents, so that sums stay exact. */
export interface Price {
  cents: number
  /** The day of the source's figure, as YYYY-MM-DD. */
  date: string
}

/** One version of a printing: a variant, and the special foil or stamp it has, if any. */
export interface PriceVersion {
  /** See VARIANTS. */
  variant: string
  /** The source's word, such as "pokeball". Empty for the plain foil. */
  foil: string
  /** The source's words, separated by spaces. Empty without a stamp. */
  stamp: string
  /** Null when it is unknown. */
  price: Price | null
}

/** The prices of one variant of a card, for the card page. */
export interface VariantPrice {
  variant: string
  /** Of the plain version, or of the cheapest special one when there is no plain one. */
  price: Price | null
  hasPlain: boolean
  /** Special foils and stamped versions. */
  special: PriceVersion[]
}

/** A sum that never hides what is unknown. */
export interface PriceTotal {
  /** Only of the copies with a price. */
  cents: number
  /** Copies with a price. */
  priced: number
  /** Copies without a price. */
  unknown: number
  /** The names of the cards without a price. */
  unknownNames: string[]
  /** The days of the oldest and newest price. Null when nothing has a price. */
  dates: { from: string; to: string } | null
}

export interface DeckPrice {
  /** With the printings that are in the deck, each in its cheapest variant. */
  listed: PriceTotal
  /** With the cheapest printing of the same cards. */
  cheapest: PriceTotal
}

/** The price of the missing copies of a deck. */
export interface NeedsPrice extends DeckPrice {
  /** In the order of DeckNeeds.cards. Null for a card that is not missing. */
  cards: (NeedPrice | null)[]
}

export interface NeedPrice {
  /** All missing copies, with the printings in the deck. */
  listed: PriceTotal
  /** Null when no printing has a price. */
  cheapest: { setName: string; setCode: string | null; number: string; price: Price } | null
}

export interface PriceStatus {
  downloading: boolean
  /** Stored cards. */
  cards: number
  /** Stored cards with at least one price. */
  priced: number
  dates: PriceTotal['dates']
}

export interface PriceProgress {
  /** Cards that are finished, including those with recent prices. */
  done: number
  total: number
}

export type PriceDownloadResult =
  | {
      status: 'done'
      /** Cards whose prices were asked for again. 0 when all of them are recent. */
      checked: number
      failed: number
    }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string }

/** The source has new figures about once a day, so younger ones are not downloaded again. */
export const PRICE_HOURS = 12
