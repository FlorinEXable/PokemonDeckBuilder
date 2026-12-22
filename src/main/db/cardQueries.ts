import type { DatabaseSync } from 'node:sqlite'
import type { CardVersion } from '../../core/cards/compare'
import type { LegalityCard, LegalitySet } from '../../core/legality'
import type { CardMatch, CardStatus, UpdateSummary } from '../../shared/api'
import type { ImageCard } from '../cards/images'

const MAX_MATCHES = 100

export function getCardCounts(db: DatabaseSync): Omit<CardStatus, 'updating'> {
  const count = (table: 'cards' | 'sets') =>
    Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.['n'])
  const last = db.prepare('SELECT summary FROM update_log ORDER BY id DESC LIMIT 1').get()
  return {
    cards: count('cards'),
    sets: count('sets'),
    lastUpdate: last ? (JSON.parse(String(last['summary'])) as UpdateSummary) : null,
  }
}

export function getCardVersions(db: DatabaseSync): CardVersion[] {
  return db
    .prepare('SELECT id, name, content_hash AS hash FROM cards')
    .all() as unknown as CardVersion[]
}

export function getSetIds(db: DatabaseSync): string[] {
  return db
    .prepare('SELECT id FROM sets')
    .all()
    .map((row) => String(row['id']))
}

/** Every printing and set, with only what the legality rules need. */
export function getLegalityData(db: DatabaseSync): {
  cards: LegalityCard[]
  sets: LegalitySet[]
} {
  return {
    cards: db
      .prepare(
        'SELECT id, set_id AS setId, name, category, mark, energy_type AS energyType FROM cards',
      )
      .all() as unknown as LegalityCard[],
    sets: db
      .prepare('SELECT id, release_date AS releaseDate, legal_from AS legalFrom FROM sets')
      .all() as unknown as LegalitySet[],
  }
}

export type FoundCard = LegalityCard & Omit<CardMatch, 'legality'>

export function findCardsByName(db: DatabaseSync, name: string): FoundCard[] {
  // Only letters and numbers reach the query, so nothing in it can act as search syntax.
  const words = name.normalize('NFC').match(/[\p{L}\p{N}]+/gu)
  if (!words) return []
  const query = `name : (${words.map((word) => `"${word}" *`).join(' AND ')})`
  return db
    .prepare(
      `SELECT cards.id, set_id AS setId, cards.name, category, mark, energy_type AS energyType,
              number, sets.name AS setName
       FROM card_search
       JOIN cards ON cards.id = card_search.card_id
       JOIN sets ON sets.id = cards.set_id
       WHERE card_search MATCH ?
       ORDER BY sets.release_date DESC, sets.id, cards.number
       LIMIT ${MAX_MATCHES}`,
    )
    .all(query) as unknown as FoundCard[]
}

export function getImageCard(db: DatabaseSync, id: string): ImageCard | undefined {
  return db.prepare('SELECT id, set_id AS setId, number, image FROM cards WHERE id = ?').get(id) as
    ImageCard | undefined
}
