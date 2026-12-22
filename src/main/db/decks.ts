import type { DatabaseSync } from 'node:sqlite'
import type { CardListItem } from '../../shared/browse'
import { MAX_COPIES, type DeckSummary } from '../../shared/decks'

/** What a deck remembers about a card, so it stays readable when the card data changes. */
export type SavedCard = Pick<CardListItem, 'id' | 'name' | 'setName' | 'setCode' | 'number'>
export type SavedDeckCard = SavedCard & { count: number }

/** Last changed first. */
export function listDecks(db: DatabaseSync): DeckSummary[] {
  return db
    .prepare(
      `SELECT id, name, updated_at AS updatedAt,
              (SELECT COALESCE(SUM(count), 0) FROM deck_cards WHERE deck_id = decks.id) AS cards
       FROM decks ORDER BY updated_at DESC, id DESC`,
    )
    .all() as unknown as DeckSummary[]
}

export function getSavedDeck(
  db: DatabaseSync,
  id: number,
): { id: number; name: string; cards: SavedDeckCard[] } | undefined {
  const deck = db.prepare('SELECT id, name FROM decks WHERE id = ?').get(id)
  if (!deck) return undefined
  const cards = db
    .prepare(
      `SELECT card_id AS id, name, set_name AS setName, set_code AS setCode, number, count
       FROM deck_cards WHERE deck_id = ?`,
    )
    .all(id) as unknown as SavedDeckCard[]
  return { id, name: String(deck['name']), cards }
}

/** Returns the id of the new deck. */
export function createDeck(db: DatabaseSync, name: string): number {
  const now = new Date().toISOString()
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO decks (name, format, created_at, updated_at) VALUES (?, 'standard', ?, ?)`,
    )
    .run(name, now, now)
  return Number(lastInsertRowid)
}

/** Returns the id of the copy. */
export function copyDeck(db: DatabaseSync, id: number, name: string): number {
  return transaction(db, () => {
    const now = new Date().toISOString()
    const { changes, lastInsertRowid } = db
      .prepare(
        `INSERT INTO decks (name, format, created_at, updated_at)
         SELECT ?, format, ?, ? FROM decks WHERE id = ?`,
      )
      .run(name, now, now, id)
    if (!changes) throw noDeck()
    const copy = Number(lastInsertRowid)
    db.prepare(
      `INSERT INTO deck_cards (deck_id, card_id, count, name, set_name, set_code, number)
       SELECT ?, card_id, count, name, set_name, set_code, number
       FROM deck_cards WHERE deck_id = ?`,
    ).run(copy, id)
    return copy
  })
}

export function renameDeck(db: DatabaseSync, id: number, name: string): void {
  const { changes } = db
    .prepare('UPDATE decks SET name = ?, updated_at = ? WHERE id = ?')
    .run(name, new Date().toISOString(), id)
  if (!changes) throw noDeck()
}

export function deleteDeck(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM decks WHERE id = ?').run(id)
}

/**
 * Adds copies of a printing, or removes them when `change` is negative. A change instead of a new
 * count keeps quick clicks from overwriting each other.
 */
export function changeCopies(
  db: DatabaseSync,
  deckId: number,
  card: SavedCard,
  change: number,
): void {
  transaction(db, () => {
    const { changes } = db
      .prepare('UPDATE decks SET updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), deckId)
    if (!changes) throw noDeck()

    const row = db
      .prepare('SELECT count FROM deck_cards WHERE deck_id = ? AND card_id = ?')
      .get(deckId, card.id)
    const count = Math.min(Number(row?.['count'] ?? 0) + change, MAX_COPIES)
    if (count <= 0) {
      db.prepare('DELETE FROM deck_cards WHERE deck_id = ? AND card_id = ?').run(deckId, card.id)
      return
    }
    db.prepare(
      `INSERT INTO deck_cards (deck_id, card_id, count, name, set_name, set_code, number)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (deck_id, card_id) DO UPDATE SET
         count = excluded.count, name = excluded.name, set_name = excluded.set_name,
         set_code = excluded.set_code, number = excluded.number`,
    ).run(deckId, card.id, count, card.name, card.setName, card.setCode, card.number)
  })
}

const noDeck = () => new Error('This deck no longer exists.')

function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
