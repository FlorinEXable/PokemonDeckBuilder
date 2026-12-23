import type { DatabaseSync } from 'node:sqlite'
import type { CardListItem } from '../../shared/browse'
import { MAX_COPIES, type DeckSummary, type DeckVersion } from '../../shared/decks'

/** What a deck remembers about a card, so it stays readable when the card data changes. */
export type SavedCard = Pick<CardListItem, 'id' | 'name' | 'setName' | 'setCode' | 'number'>
export type SavedDeckCard = SavedCard & { count: number }

/** Legality is not stored, so the caller must add it. */
export type SavedDeckSummary = Omit<DeckSummary, 'notLegal' | 'rotation'>

/** Last changed first. */
export function listDecks(db: DatabaseSync): SavedDeckSummary[] {
  return db
    .prepare(
      `SELECT id, name, created_at AS createdAt, updated_at AS updatedAt,
              (SELECT COALESCE(SUM(count), 0) FROM deck_cards WHERE deck_id = decks.id) AS cards,
              (SELECT COUNT(*) FROM games WHERE deck_id = decks.id) AS games,
              (SELECT COUNT(*) FROM matchups WHERE deck_id = decks.id) AS plans
       FROM decks ORDER BY updated_at DESC, id DESC`,
    )
    .all() as unknown as SavedDeckSummary[]
}

export function getSavedDeck(
  db: DatabaseSync,
  id: number,
): { id: number; name: string; createdAt: string; cards: SavedDeckCard[] } | undefined {
  const deck = db.prepare('SELECT name, created_at FROM decks WHERE id = ?').get(id)
  if (!deck) return undefined
  const cards = db
    .prepare(`SELECT ${SAVED_CARD} FROM deck_cards WHERE deck_id = ?`)
    .all(id) as unknown as SavedDeckCard[]
  return { id, name: String(deck['name']), createdAt: String(deck['created_at']), cards }
}

/** The columns of a SavedDeckCard, in every table that holds one. */
export const SAVED_CARD =
  'card_id AS id, name, set_name AS setName, set_code AS setCode, number, count'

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

/** Creates a deck that already holds cards. Returns its id. */
export function createDeckWith(
  db: DatabaseSync,
  name: string,
  cards: readonly SavedDeckCard[],
): number {
  return transaction(db, () => {
    const id = createDeck(db, name)
    insertCards(db, id, cards)
    return id
  })
}

/** Copies the plans and notes too, but not the games: the original played them. Returns the id. */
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
    db.prepare(
      `INSERT INTO matchups (deck_id, opponent_id, plan, notes)
       SELECT ?, opponent_id, plan, notes FROM matchups WHERE deck_id = ?`,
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

/** Puts other cards in a deck, in place of everything it holds. */
export function replaceCards(
  db: DatabaseSync,
  deckId: number,
  cards: readonly SavedDeckCard[],
): void {
  transaction(db, () => {
    const { changes } = db
      .prepare('UPDATE decks SET updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), deckId)
    if (!changes) throw noDeck()
    db.prepare('DELETE FROM deck_cards WHERE deck_id = ?').run(deckId)
    insertCards(db, deckId, cards)
  })
}

function insertCards(db: DatabaseSync, deckId: number, cards: readonly SavedDeckCard[]): void {
  const insert = db.prepare(
    `INSERT INTO deck_cards (deck_id, card_id, count, name, set_name, set_code, number)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const { id, count, name, setName, setCode, number } of cards) {
    insert.run(deckId, id, count, name, setName, setCode, number)
  }
}

/** Newest first. */
export function listVersions(db: DatabaseSync, deckId: number): DeckVersion[] {
  return db
    .prepare(
      `SELECT id, name, created_at AS createdAt,
              (SELECT COALESCE(SUM(count), 0) FROM deck_version_cards
               WHERE version_id = deck_versions.id) AS cards
       FROM deck_versions WHERE deck_id = ? ORDER BY created_at DESC, id DESC`,
    )
    .all(deckId) as unknown as DeckVersion[]
}

/** Keeps a snapshot of the cards that are in the deck now. */
export function saveVersion(db: DatabaseSync, deckId: number, name: string): void {
  transaction(db, () => {
    const { changes, lastInsertRowid } = db
      .prepare(
        `INSERT INTO deck_versions (deck_id, name, created_at)
         SELECT id, ?, ? FROM decks WHERE id = ?`,
      )
      .run(name, new Date().toISOString(), deckId)
    if (!changes) throw noDeck()
    db.prepare(
      `INSERT INTO deck_version_cards (version_id, card_id, count, name, set_name, set_code, number)
       SELECT ?, card_id, count, name, set_name, set_code, number
       FROM deck_cards WHERE deck_id = ?`,
    ).run(lastInsertRowid, deckId)
  })
}

export function getVersionCards(
  db: DatabaseSync,
  deckId: number,
  versionId: number,
): SavedDeckCard[] {
  const version = db
    .prepare('SELECT id FROM deck_versions WHERE id = ? AND deck_id = ?')
    .get(versionId, deckId)
  if (!version) throw new Error('This version no longer exists.')
  return db
    .prepare(`SELECT ${SAVED_CARD} FROM deck_version_cards WHERE version_id = ?`)
    .all(versionId) as unknown as SavedDeckCard[]
}

export function deleteVersion(db: DatabaseSync, versionId: number): void {
  db.prepare('DELETE FROM deck_versions WHERE id = ?').run(versionId)
}

const noDeck = () => new Error('This deck no longer exists.')

export function transaction<T>(db: DatabaseSync, work: () => T): T {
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
