import type { DatabaseSync } from 'node:sqlite'
import type { Game, GameResult, MatchupText, NewGame } from '../../shared/matchups'
import { SAVED_CARD, transaction, type SavedDeckCard } from './decks'

export interface SavedOpponent {
  id: number
  name: string
  createdAt: string
  cards: SavedDeckCard[]
}

export function listOpponents(db: DatabaseSync): SavedOpponent[] {
  const opponents = db.prepare('SELECT id, name, created_at FROM opponents ORDER BY id').all()
  return opponents.map(({ id, name, created_at }) => ({
    id: Number(id),
    name: String(name),
    createdAt: String(created_at),
    cards: getCards(db, Number(id)),
  }))
}

export function getOpponent(db: DatabaseSync, id: number): SavedOpponent | undefined {
  const opponent = db.prepare('SELECT name, created_at FROM opponents WHERE id = ?').get(id)
  return (
    opponent && {
      id,
      name: String(opponent['name']),
      createdAt: String(opponent['created_at']),
      cards: getCards(db, id),
    }
  )
}

function getCards(db: DatabaseSync, opponentId: number): SavedDeckCard[] {
  return db
    .prepare(`SELECT ${SAVED_CARD} FROM opponent_cards WHERE opponent_id = ?`)
    .all(opponentId) as unknown as SavedDeckCard[]
}

/** Returns the id of the new opposing deck. */
export function createOpponent(db: DatabaseSync, name: string): number {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO opponents (name, created_at) VALUES (?, ?)')
    .run(name, new Date().toISOString())
  return Number(lastInsertRowid)
}

export function renameOpponent(db: DatabaseSync, id: number, name: string): void {
  const { changes } = db.prepare('UPDATE opponents SET name = ? WHERE id = ?').run(name, id)
  if (!changes) throw noOpponent()
}

/** Also deletes its plans, notes and games with every deck of the user. */
export function deleteOpponent(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM opponents WHERE id = ?').run(id)
}

/** Replaces the whole list. */
export function setOpponentCards(
  db: DatabaseSync,
  opponentId: number,
  cards: readonly SavedDeckCard[],
): void {
  transaction(db, () => {
    if (!db.prepare('SELECT id FROM opponents WHERE id = ?').get(opponentId)) throw noOpponent()
    db.prepare('DELETE FROM opponent_cards WHERE opponent_id = ?').run(opponentId)
    const insert = db.prepare(
      `INSERT INTO opponent_cards (opponent_id, card_id, count, name, set_name, set_code, number)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const { id, count, name, setName, setCode, number } of cards) {
      insert.run(opponentId, id, count, name, setName, setCode, number)
    }
  })
}

/** Empty when nothing was written yet. */
export function getMatchupText(db: DatabaseSync, deckId: number, opponentId: number): MatchupText {
  const row = db
    .prepare('SELECT plan, notes FROM matchups WHERE deck_id = ? AND opponent_id = ?')
    .get(deckId, opponentId)
  return { plan: String(row?.['plan'] ?? ''), notes: String(row?.['notes'] ?? '') }
}

export function saveMatchupText(
  db: DatabaseSync,
  deckId: number,
  opponentId: number,
  { plan, notes }: MatchupText,
): void {
  if (!plan.trim() && !notes.trim()) {
    db.prepare('DELETE FROM matchups WHERE deck_id = ? AND opponent_id = ?').run(deckId, opponentId)
    return
  }
  const { changes } = db
    .prepare(
      `INSERT INTO matchups (deck_id, opponent_id, plan, notes)
       SELECT decks.id, opponents.id, ?, ? FROM decks, opponents
       WHERE decks.id = ? AND opponents.id = ?
       ON CONFLICT (deck_id, opponent_id) DO UPDATE SET
         plan = excluded.plan, notes = excluded.notes`,
    )
    .run(plan, notes, deckId, opponentId)
  if (!changes) throw noMatchup()
}

/** Every plan or note, without its text. */
export function listMatchupTexts(db: DatabaseSync): { deckId: number; opponentId: number }[] {
  return db
    .prepare('SELECT deck_id AS deckId, opponent_id AS opponentId FROM matchups')
    .all() as unknown as { deckId: number; opponentId: number }[]
}

/** Every game of every deck, without the details. */
export function listResults(
  db: DatabaseSync,
): { deckId: number; opponentId: number; result: GameResult }[] {
  return db
    .prepare('SELECT deck_id AS deckId, opponent_id AS opponentId, result FROM games')
    .all() as unknown as { deckId: number; opponentId: number; result: GameResult }[]
}

/** Last played first. */
export function listGames(db: DatabaseSync, deckId: number, opponentId: number): Game[] {
  return db
    .prepare(
      `SELECT id, played_on, result, went_first, note FROM games
       WHERE deck_id = ? AND opponent_id = ? ORDER BY played_on DESC, id DESC`,
    )
    .all(deckId, opponentId)
    .map((row) => ({
      id: Number(row['id']),
      playedOn: String(row['played_on']),
      result: row['result'] as GameResult,
      wentFirst: row['went_first'] === null ? null : row['went_first'] === 1,
      note: String(row['note']),
    }))
}

export function addGame(
  db: DatabaseSync,
  deckId: number,
  opponentId: number,
  { playedOn, result, wentFirst, note }: NewGame,
): void {
  const { changes } = db
    .prepare(
      `INSERT INTO games (deck_id, opponent_id, played_on, result, went_first, note)
       SELECT decks.id, opponents.id, ?, ?, ?, ? FROM decks, opponents
       WHERE decks.id = ? AND opponents.id = ?`,
    )
    .run(playedOn, result, toNumber(wentFirst), note, deckId, opponentId)
  if (!changes) throw noMatchup()
}

export function updateGame(
  db: DatabaseSync,
  id: number,
  { playedOn, result, wentFirst, note }: NewGame,
): void {
  const { changes } = db
    .prepare('UPDATE games SET played_on = ?, result = ?, went_first = ?, note = ? WHERE id = ?')
    .run(playedOn, result, toNumber(wentFirst), note, id)
  if (!changes) throw new Error('This game no longer exists.')
}

export function deleteGame(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM games WHERE id = ?').run(id)
}

/** SQLite has no true and false. */
const toNumber = (value: boolean | null) => (value === null ? null : Number(value))

const noOpponent = () => new Error('This opposing deck no longer exists.')
const noMatchup = () => new Error('This deck or the opposing deck no longer exists.')
