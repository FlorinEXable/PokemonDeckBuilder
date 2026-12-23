import type { Card, CardSet } from './cards'
import type { Legality } from './legality'

export const SORTS = ['newest', 'oldest', 'name', 'hp-high', 'hp-low'] as const
export type CardSort = (typeof SORTS)[number]

export const OWNED_CHOICES = ['owned', 'not-owned'] as const

/**
 * A card must pass every filter. Within a list, one matching value is enough, and an empty list
 * allows everything. NO_VALUE matches cards that lack the value.
 */
export interface CardFilters {
  legality: Legality['status'][]
  /** Whether the user owns a copy: of this printing, or of any when each card is shown once. */
  owned: (typeof OWNED_CHOICES)[number][]
  /** Set ids. */
  sets: string[]
  kinds: string[]
  types: string[]
  stages: string[]
  marks: string[]
  rarities: string[]
  weaknesses: string[]
  tags: string[]
  retreats: number[]
  hpMin: number | null
  hpMax: number | null
  /** A name from Catalog.pokemon: every card that shows this Pokémon, in any form. */
  pokemon: string | null
}

/** What the card browser asks for. */
export interface CardQuery extends CardFilters {
  /** The start of each word to find, in any order. */
  text: string
  /** Whether to look for `text` in attacks, Abilities and effects too, or only in names. */
  searchCardText: boolean
  sort: CardSort
}

/** In the order they are listed. Stored cards can have others. */
export const CARD_KINDS: readonly string[] = [
  'Pokemon',
  'Item',
  'Supporter',
  'Stadium',
  'Tool',
  'Basic Energy',
  'Special Energy',
]

/** Stands for a missing regulation mark or rarity. */
export const NO_VALUE = ''

export const NO_FILTERS: CardFilters = {
  legality: [],
  owned: [],
  sets: [],
  kinds: [],
  types: [],
  stages: [],
  marks: [],
  rarities: [],
  weaknesses: [],
  tags: [],
  retreats: [],
  hpMin: null,
  hpMax: null,
  pokemon: null,
}

/** How many filters are used. The lowest and highest HP are one filter. */
export function countFilters(filters: CardFilters): number {
  const { hpMin, hpMax, pokemon, ...lists } = filters
  const used = (Object.keys(NO_FILTERS) as (keyof CardFilters)[]).filter(
    (key) => key in lists && (filters[key] as unknown[]).length > 0,
  ).length
  return used + (hpMin !== null || hpMax !== null ? 1 : 0) + (pokemon !== null ? 1 : 0)
}

export const EMPTY_QUERY: CardQuery = {
  ...NO_FILTERS,
  text: '',
  searchCardText: false,
  sort: 'newest',
}

/** The values that stored cards really have, so new ones appear without a code change. */
export interface FilterOptions {
  /** Newest first. */
  sets: { id: string; name: string }[]
  /** See CARD_KINDS. */
  kinds: string[]
  types: string[]
  stages: string[]
  marks: string[]
  rarities: string[]
  weaknesses: string[]
  tags: string[]
  retreats: number[]
  hp: number[]
}

/** One printing in the results. */
export interface CardListItem {
  id: string
  name: string
  /** See CARD_KINDS. */
  kind: string
  setName: string
  /** Code used by Pokémon TCG Live. */
  setCode: string | null
  number: string
  mark: string | null
  rarity: string | null
  legality: Legality
}

/** A card in the results that show each card once, as one of its matching printings. */
export interface GroupedCard extends CardListItem {
  /** The ids of all its stored printings, also those that do not match. */
  printings: string[]
}

export interface GroupedResults {
  cards: GroupedCard[]
  /** How many printings match. */
  matching: number
}

/** Everything the page of one card shows. */
export interface CardDetails {
  card: Card
  set: CardSet
  legality: Legality
  /** Every printing of the same card, this one included. Newest first. */
  printings: CardListItem[]
  /** Different cards with the same name, which share its limit of 4 in a deck. Newest first. */
  sameName: CardListItem[]
  /** Steps from first to last, or empty when the card has no evolutions. */
  evolution: EvolutionStep[][]
}

export interface EvolutionStep {
  name: string
  /** An example of a card with this name. Null for the shown card, and when none is stored. */
  card: CardListItem | null
}

/** What can be browsed. */
export interface Catalog {
  /** In alphabetical order. */
  pokemon: { name: string; cards: number }[]
  /** Newest first. */
  sets: SetSummary[]
}

export type SetSummary = Pick<
  CardSet,
  'id' | 'name' | 'seriesName' | 'liveCode' | 'releaseDate'
> & { cards: number }
