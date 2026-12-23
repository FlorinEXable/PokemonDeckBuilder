import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { ENERGY_CODES } from '../../core/cards/normalize'
import type { EvolutionLink } from '../../core/cards/evolution'
import {
  CARD_KINDS,
  type CardListItem,
  type CardQuery,
  type CardSort,
  type FilterOptions,
  type SetSummary,
} from '../../shared/browse'

/** Legality is not stored, so the caller must add it. */
export type StoredListItem = Omit<CardListItem, 'legality'>

/** Trainers and Energy are split up, so that one filter covers "Pokémon or Supporter". */
const KIND = `CASE category
  WHEN 'Trainer' THEN COALESCE(trainer_type, 'Trainer')
  WHEN 'Energy' THEN COALESCE(energy_type || ' Energy', 'Energy')
  ELSE category END`

type ListFilter = Exclude<
  { [K in keyof CardQuery]: CardQuery[K] extends unknown[] ? K : never }[keyof CardQuery],
  'legality' | 'owned'
>

/** SQL that is true when a card has one of the values in the JSON list `?`. */
const LIST_FILTERS: Readonly<Record<ListFilter, string>> = {
  sets: 'cards.set_id IN (SELECT value FROM json_each(?))',
  kinds: `${KIND} IN (SELECT value FROM json_each(?))`,
  stages: 'cards.stage IN (SELECT value FROM json_each(?))',
  marks: `COALESCE(cards.mark, '') IN (SELECT value FROM json_each(?))`,
  rarities: `COALESCE(cards.rarity, '') IN (SELECT value FROM json_each(?))`,
  retreats: 'cards.retreat IN (SELECT value FROM json_each(?))',
  types: linked('card_types', 'type'),
  weaknesses: linked('weaknesses', 'type'),
  tags: linked('card_tags', 'tag'),
}

function linked(table: string, column: string): string {
  return `cards.id IN (SELECT card_id FROM ${table}
                       WHERE ${column} IN (SELECT value FROM json_each(?)))`
}

/** Numbers such as "B" come after the real numbers. */
const BY_NUMBER = `sets.id, cards.number GLOB '[0-9]*' DESC, CAST(cards.number AS INTEGER), cards.number`
const NEWEST = `sets.release_date DESC NULLS LAST, ${BY_NUMBER}`
const ORDER: Readonly<Record<CardSort, string>> = {
  newest: NEWEST,
  oldest: `sets.release_date ASC NULLS LAST, ${BY_NUMBER}`,
  name: `cards.name COLLATE NOCASE, ${NEWEST}`,
  'hp-high': `cards.hp DESC NULLS LAST, cards.name COLLATE NOCASE, ${NEWEST}`,
  'hp-low': `cards.hp ASC NULLS LAST, cards.name COLLATE NOCASE, ${NEWEST}`,
}

const LIST_ITEMS = `
  SELECT cards.id, cards.name, ${KIND} AS kind, sets.name AS setName, sets.live_code AS setCode, number, mark, rarity
  FROM cards JOIN sets ON sets.id = cards.set_id`

/** Every matching printing in order. The caller must apply the filters it leaves out. */
export function queryCards(
  db: DatabaseSync,
  query: Omit<CardQuery, 'legality' | 'owned' | 'pokemon'>,
): StoredListItem[] {
  const where: string[] = []
  const values: SQLInputValue[] = []
  const add = (condition: string, value: SQLInputValue) => {
    where.push(condition)
    values.push(value)
  }

  const search = searchExpression(query.text, query.searchCardText)
  if (search) {
    add('cards.id IN (SELECT card_id FROM card_search WHERE card_search MATCH ?)', search)
  }
  for (const [filter, condition] of Object.entries(LIST_FILTERS)) {
    const wanted = query[filter as ListFilter]
    if (wanted.length) add(condition, JSON.stringify(wanted))
  }
  if (query.hpMin !== null) add('cards.hp >= ?', query.hpMin)
  if (query.hpMax !== null) add('cards.hp <= ?', query.hpMax)

  return db
    .prepare(
      `${LIST_ITEMS}
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ${ORDER[query.sort]}`,
    )
    .all(...values) as unknown as StoredListItem[]
}

/** Newest first. */
export function listCardsById(db: DatabaseSync, ids: string[]): StoredListItem[] {
  return db
    .prepare(`${LIST_ITEMS} WHERE cards.id IN (SELECT value FROM json_each(?)) ORDER BY ${NEWEST}`)
    .all(JSON.stringify(ids)) as unknown as StoredListItem[]
}

/** What is stored about a card in a deck, besides the list item. */
export interface DeckFacts {
  stage: string | null
  /** Only the card directly before it. */
  evolvesFrom: string | null
  tags: string[]
  /** See DeckCardInfo. */
  attackTypes: string[]
  /** See DeckCardInfo. */
  canStart: boolean
}

/** On cards that can start the game although they are not Basic Pokémon: Cinderace, Snorlax Doll. */
const SETUP_TEXT = '%in your hand when you are setting up to play%'

/** By card id. */
export function getDeckFacts(db: DatabaseSync, ids: string[]): Map<string, DeckFacts> {
  const rows = db
    .prepare(
      `SELECT id, stage, evolves_from AS evolvesFrom,
              (SELECT json_group_array(tag) FROM card_tags WHERE card_id = cards.id) AS tags,
              (SELECT json_group_array(DISTINCT value) FROM attacks, json_each(attacks.cost)
               WHERE card_id = cards.id AND value <> 'Colorless') AS attackTypes,
              (cards.effect LIKE $setup OR EXISTS
                (SELECT 1 FROM abilities WHERE card_id = cards.id AND effect LIKE $setup)) AS canStart
       FROM cards WHERE id IN (SELECT value FROM json_each($ids))`,
    )
    .all({ $ids: JSON.stringify(ids), $setup: SETUP_TEXT }) as unknown as (Pick<
    DeckFacts,
    'stage' | 'evolvesFrom'
  > &
    Record<'id' | 'tags' | 'attackTypes', string> & { canStart: number | null })[]
  return new Map(
    rows.map(({ id, tags, attackTypes, canStart, ...facts }) => [
      id,
      {
        ...facts,
        tags: JSON.parse(tags) as string[],
        attackTypes: JSON.parse(attackTypes) as string[],
        canStart: canStart === 1,
      },
    ]),
  )
}

/** Newest first, but cards without a picture in the main source come last. */
export function listExamples(db: DatabaseSync, names: string[]): StoredListItem[] {
  return db
    .prepare(
      `${LIST_ITEMS} WHERE cards.name IN (SELECT value FROM json_each(?))
       ORDER BY cards.image IS NULL, ${NEWEST}`,
    )
    .all(JSON.stringify(names)) as unknown as StoredListItem[]
}

/** The variants of every stored card, by card id. Empty for a card without any. */
export function getVariants(db: DatabaseSync): Record<string, string[]> {
  const variants: Record<string, string[]> = {}
  const rows = db
    .prepare('SELECT id, variant FROM cards LEFT JOIN variants ON card_id = id')
    .all() as unknown as { id: string; variant: string | null }[]
  for (const { id, variant } of rows) {
    const list = (variants[id] ??= [])
    if (variant !== null) list.push(variant)
  }
  return variants
}

/** Only the cards that evolve. */
export function getEvolutionLinks(db: DatabaseSync): EvolutionLink[] {
  return db
    .prepare(
      `SELECT DISTINCT name, evolves_from AS evolvesFrom FROM cards
       WHERE evolves_from IS NOT NULL`,
    )
    .all() as unknown as EvolutionLink[]
}

/** Newest first. */
export function getSetSummaries(db: DatabaseSync): SetSummary[] {
  return db
    .prepare(
      `SELECT id, name, series_name AS seriesName, live_code AS liveCode,
              release_date AS releaseDate,
              (SELECT COUNT(*) FROM cards WHERE set_id = sets.id) AS cards
       FROM sets ORDER BY release_date DESC NULLS LAST, id`,
    )
    .all() as unknown as SetSummary[]
}

/** Null when there is nothing to search for. */
function searchExpression(text: string, everywhere: boolean): string | null {
  // Only letters and numbers reach the query, so nothing in it can act as search syntax.
  const words = text.normalize('NFC').match(/[\p{L}\p{N}]+/gu)
  if (!words) return null
  const all = words.map((word) => `"${word}" *`).join(' AND ')
  return everywhere ? all : `name : (${all})`
}

const STAGES = ['Basic', 'Stage 1', 'Stage 2']
const TYPES = Object.keys(ENERGY_CODES)

export function getFilterOptions(db: DatabaseSync): FilterOptions {
  const list = <T extends string | number>(expression: string, table = 'cards') =>
    db
      .prepare(
        `SELECT DISTINCT ${expression} AS value FROM ${table}
         WHERE ${expression} IS NOT NULL ORDER BY value`,
      )
      .all()
      .map((row) => row['value'] as T)
  return {
    sets: db
      .prepare('SELECT id, name FROM sets ORDER BY release_date DESC NULLS LAST, id')
      .all() as unknown as FilterOptions['sets'],
    kinds: knownFirst(list(KIND), CARD_KINDS),
    types: knownFirst(list('type', 'card_types'), TYPES),
    stages: knownFirst(list('stage'), STAGES),
    marks: list(`COALESCE(mark, '')`),
    rarities: list(`COALESCE(rarity, '')`),
    weaknesses: knownFirst(list('type', 'weaknesses'), TYPES),
    tags: list('tag', 'card_tags'),
    retreats: list('retreat'),
    hp: list('hp'),
  }
}

/** In the usual order, followed by anything the app does not know. */
function knownFirst(values: string[], order: readonly string[]): string[] {
  const known = order.filter((value) => values.includes(value))
  return [...known, ...values.filter((value) => !order.includes(value))]
}
