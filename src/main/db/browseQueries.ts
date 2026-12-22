import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { ENERGY_CODES } from '../../core/cards/normalize'
import type { CardListItem, CardQuery, CardSort, FilterOptions } from '../../shared/browse'

/** Trainers and Energy are split up, so that one filter covers "Pokémon or Supporter". */
const KIND = `CASE category
  WHEN 'Trainer' THEN COALESCE(trainer_type, 'Trainer')
  WHEN 'Energy' THEN COALESCE(energy_type || ' Energy', 'Energy')
  ELSE category END`

type ListFilter = Exclude<
  { [K in keyof CardQuery]: CardQuery[K] extends unknown[] ? K : never }[keyof CardQuery],
  'legality'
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

/** Every matching printing in order. Legality is not stored, so the caller must filter by it. */
export function queryCards(
  db: DatabaseSync,
  query: Omit<CardQuery, 'legality'>,
): Omit<CardListItem, 'legality'>[] {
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
      `SELECT cards.id, cards.name, sets.name AS setName, sets.live_code AS setCode, number, mark
       FROM cards JOIN sets ON sets.id = cards.set_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY ${ORDER[query.sort]}`,
    )
    .all(...values) as unknown as Omit<CardListItem, 'legality'>[]
}

/** Null when there is nothing to search for. */
function searchExpression(text: string, everywhere: boolean): string | null {
  // Only letters and numbers reach the query, so nothing in it can act as search syntax.
  const words = text.normalize('NFC').match(/[\p{L}\p{N}]+/gu)
  if (!words) return null
  const all = words.map((word) => `"${word}" *`).join(' AND ')
  return everywhere ? all : `name : (${all})`
}

const KINDS = ['Pokemon', 'Item', 'Supporter', 'Stadium', 'Tool', 'Basic Energy', 'Special Energy']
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
    kinds: knownFirst(list(KIND), KINDS),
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
