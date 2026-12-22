export type CardCategory = 'Pokemon' | 'Trainer' | 'Energy'

export interface CardSet {
  id: string
  name: string
  seriesId: string
  seriesName: string
  /** Code used by Pokémon TCG Live, such as TEF. */
  liveCode: string | null
  releaseDate: string | null
  /** Replaces the default legal delay after release when a set has its own date. */
  legalFrom: string | null
  logo: string | null
  symbol: string | null
}

export interface Attack {
  name: string
  /** One entry per Energy. Empty for a free attack. */
  cost: string[]
  damage: number | null
  damageSymbol: string | null
  effect: string | null
}

export interface Ability {
  name: string
  type: string
  effect: string | null
}

export interface TypeModifier {
  type: string
  value: string | null
}

/** One printing of a card. */
export interface Card {
  id: string
  setId: string
  number: string
  name: string
  category: CardCategory
  hp: number | null
  /** Basic, Stage 1 or Stage 2; older cards have others, such as VMAX. */
  stage: string | null
  evolvesFrom: string | null
  retreat: number | null
  mark: string | null
  rarity: string | null
  artist: string | null
  /** Item, Supporter, Stadium or Tool. */
  trainerType: string | null
  energyType: 'Basic' | 'Special' | null
  effect: string | null
  /** Address without the quality and file type, or null when the main source has no image. */
  image: string | null
  types: string[]
  attacks: Attack[]
  abilities: Ability[]
  weaknesses: TypeModifier[]
  resistances: TypeModifier[]
  tags: string[]
  variants: string[]
}

/** Something in the downloaded data that a person should look at. It does not stop the download. */
export interface CardIssue {
  kind:
    | 'unknown-set'
    | 'unknown-value'
    | 'incomplete-set'
    | 'missing-data'
    | 'source-conflict'
    | 'unused-correction'
  /** A card or set id. */
  subject: string
  message: string
}
