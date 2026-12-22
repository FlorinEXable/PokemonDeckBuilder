import type { Card, CardSet } from './cards'
import type { Legality } from './legality'

export const SORTS = ['newest', 'oldest', 'name', 'hp-high', 'hp-low'] as const
export type CardSort = (typeof SORTS)[number]

/**
 * A card must pass every filter. Within a list, one matching value is enough, and an empty list
 * allows everything. NO_VALUE matches cards that lack the value.
 */
export interface CardFilters {
  legality: Legality['status'][]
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

/** Stands for a missing regulation mark or rarity. */
export const NO_VALUE = ''

export const NO_FILTERS: CardFilters = {
  legality: [],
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
  /** Pokemon, Item, Supporter, Stadium, Tool, Basic Energy and Special Energy. */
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
  setName: string
  /** Code used by Pokémon TCG Live. */
  setCode: string | null
  number: string
  mark: string | null
  legality: Legality
}

/** Everything the page of one card shows. */
export interface CardDetails {
  card: Card
  set: CardSet
  legality: Legality
  /** Other printings of the same card, which count as reprints. Newest first. */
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
