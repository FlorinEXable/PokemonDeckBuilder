import type { DatabaseSync } from 'node:sqlite'
import type { CardVersion } from '../../core/cards/compare'
import type { LegalityCard, LegalitySet } from '../../core/legality'
import type { CardStatus, UpdateSummary } from '../../shared/api'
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

/** Changes with every successful update. */
export function getDataVersion(db: DatabaseSync): number {
  return Number(db.prepare('SELECT MAX(id) AS id FROM update_log').get()?.['id'] ?? 0)
}

export function getImageCard(db: DatabaseSync, id: string): ImageCard | undefined {
  return db.prepare('SELECT id, set_id AS setId, number, image FROM cards WHERE id = ?').get(id) as
    ImageCard | undefined
}
