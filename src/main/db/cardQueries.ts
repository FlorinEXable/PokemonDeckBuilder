import type { DatabaseSync } from 'node:sqlite'
import type { BanlistCard } from '../../core/banlist'
import type { CardVersion } from '../../core/cards/compare'
import type { LegalityCard, LegalitySet } from '../../core/legality'
import type { CardStatus, UpdateSummary } from '../../shared/api'
import type { Ability, Attack, Card, CardSet, TypeModifier } from '../../shared/cards'
import type { ImageCard } from '../cards/images'

/** Everything that must be equal for two Pokémon to be the same card. See LegalityCard. */
const GAME_TEXT = `CASE category WHEN 'Pokemon' THEN json_array(
    hp, stage, evolves_from, retreat,
    (SELECT json_group_array(type ORDER BY position) FROM card_types WHERE card_id = cards.id),
    (SELECT json_group_array(json_array(name, type, effect) ORDER BY position)
       FROM abilities WHERE card_id = cards.id),
    (SELECT json_group_array(json_array(name, cost, damage, damage_symbol, effect) ORDER BY position)
       FROM attacks WHERE card_id = cards.id),
    (SELECT json_group_array(type || value ORDER BY type) FROM weaknesses WHERE card_id = cards.id),
    (SELECT json_group_array(type || value ORDER BY type) FROM resistances WHERE card_id = cards.id),
    (SELECT json_group_array(tag ORDER BY tag) FROM card_tags WHERE card_id = cards.id)
  ) END AS gameText`

export function getCardCounts(db: DatabaseSync): Omit<CardStatus, 'updating'> {
  const count = (table: 'cards' | 'sets') =>
    Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.['n'])
  const last = db.prepare('SELECT summary FROM update_log ORDER BY id DESC LIMIT 1').get()
  return {
    cards: count('cards'),
    sets: count('sets'),
    // Summaries saved before `redatedSets` existed do not have it.
    lastUpdate: last
      ? {
          redatedSets: [],
          ...(JSON.parse(String(last['summary'])) as Omit<UpdateSummary, 'redatedSets'>),
        }
      : null,
  }
}

export function getCardVersions(db: DatabaseSync): CardVersion[] {
  return db
    .prepare('SELECT id, name, content_hash AS hash FROM cards')
    .all() as unknown as CardVersion[]
}

export function getSetDates(db: DatabaseSync): LegalitySet[] {
  return db
    .prepare('SELECT id, release_date AS releaseDate, legal_from AS legalFrom FROM sets')
    .all() as unknown as LegalitySet[]
}

/** Every printing and set, with only what the legality rules need. */
export function getLegalityData(db: DatabaseSync): {
  cards: LegalityCard[]
  sets: LegalitySet[]
} {
  return {
    cards: db
      .prepare(
        `SELECT id, set_id AS setId, name, category, mark, energy_type AS energyType, ${GAME_TEXT}
         FROM cards`,
      )
      .all() as unknown as LegalityCard[],
    sets: getSetDates(db),
  }
}

/** Every printing, newest first, with what a banlist can say about it. */
export function listBanlistCards(db: DatabaseSync): BanlistCard[] {
  return db
    .prepare(
      `SELECT cards.id, cards.name,
              (SELECT json_group_array(name ORDER BY position) FROM abilities
               WHERE card_id = cards.id) AS abilities,
              (SELECT json_group_array(name ORDER BY position) FROM attacks
               WHERE card_id = cards.id) AS attacks
       FROM cards JOIN sets ON sets.id = set_id
       ORDER BY release_date DESC NULLS LAST, cards.id`,
    )
    .all()
    .map((row) => ({
      id: String(row['id']),
      name: String(row['name']),
      moves: [row['abilities'], row['attacks']].flatMap(
        (names) => JSON.parse(String(names)) as string[],
      ),
    }))
}

/** Changes with every successful update. */
export function getDataVersion(db: DatabaseSync): number {
  return Number(db.prepare('SELECT MAX(id) AS id FROM update_log').get()?.['id'] ?? 0)
}

export function getImageCard(db: DatabaseSync, id: string): ImageCard | undefined {
  return db.prepare('SELECT id, set_id AS setId, number, image FROM cards WHERE id = ?').get(id) as
    ImageCard | undefined
}

/** Newest sets first, so their pictures are saved first. */
export function getCardIds(db: DatabaseSync): string[] {
  return db
    .prepare(
      `SELECT cards.id FROM cards JOIN sets ON sets.id = set_id
       ORDER BY release_date DESC NULLS LAST, cards.id`,
    )
    .all()
    .map((row) => String(row['id']))
}

/** One printing with everything that is stored about it. */
export function getCard(db: DatabaseSync, id: string): { card: Card; set: CardSet } | undefined {
  const row = db
    .prepare(
      `SELECT id, set_id AS setId, number, name, category, hp, stage, evolves_from AS evolvesFrom,
              retreat, mark, rarity, artist, trainer_type AS trainerType,
              energy_type AS energyType, effect, image
       FROM cards WHERE id = ?`,
    )
    .get(id) as Omit<Card, ListField> | undefined
  if (!row) return undefined

  const rows = (columns: string, table: string, order: string) =>
    db.prepare(`SELECT ${columns} FROM ${table} WHERE card_id = ? ORDER BY ${order}`).all(id)
  const values = (column: string, table: string, order = column) =>
    rows(column, table, order).map((found) => String(found[column]))
  const set = db
    .prepare(
      `SELECT id, name, series_id AS seriesId, series_name AS seriesName, live_code AS liveCode,
              release_date AS releaseDate, legal_from AS legalFrom, logo, symbol
       FROM sets WHERE id = ?`,
    )
    .get(row.setId) as unknown as CardSet
  return {
    set,
    card: {
      ...row,
      types: values('type', 'card_types', 'position'),
      attacks: rows(
        'name, cost, damage, damage_symbol AS damageSymbol, effect',
        'attacks',
        'position',
      ).map((attack) => ({
        ...(attack as unknown as Attack),
        cost: JSON.parse(String(attack['cost'])) as string[],
      })),
      abilities: rows('name, type, effect', 'abilities', 'position') as unknown as Ability[],
      weaknesses: rows('type, value', 'weaknesses', 'type') as unknown as TypeModifier[],
      resistances: rows('type, value', 'resistances', 'type') as unknown as TypeModifier[],
      tags: values('tag', 'card_tags'),
      variants: values('variant', 'variants'),
    },
  }
}

type ListField =
  'types' | 'attacks' | 'abilities' | 'weaknesses' | 'resistances' | 'tags' | 'variants'
