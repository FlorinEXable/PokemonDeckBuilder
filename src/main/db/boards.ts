import type { DatabaseSync } from 'node:sqlite'
import type { BoardSummary } from '../../shared/boards'

export interface StoredState {
  /** Which form the state has. */
  version: number
  /** JSON. */
  state: string
}

/** Last changed first. */
export function listBoards(db: DatabaseSync): BoardSummary[] {
  return db
    .prepare(
      'SELECT id, name, updated_at AS updatedAt FROM boards ORDER BY updated_at DESC, id DESC',
    )
    .all() as unknown as BoardSummary[]
}

export function getStoredBoard(
  db: DatabaseSync,
  id: number,
): (StoredState & { name: string }) | undefined {
  const row = db.prepare('SELECT name, version, state FROM boards WHERE id = ?').get(id)
  return (
    row && {
      name: String(row['name']),
      version: Number(row['version']),
      state: String(row['state']),
    }
  )
}

/** Returns the id of the new board. */
export function createBoard(
  db: DatabaseSync,
  name: string,
  { version, state }: StoredState,
): number {
  const now = new Date().toISOString()
  const { lastInsertRowid } = db
    .prepare(
      'INSERT INTO boards (name, created_at, updated_at, version, state) VALUES (?, ?, ?, ?, ?)',
    )
    .run(name, now, now, version, state)
  return Number(lastInsertRowid)
}

export function saveBoard(db: DatabaseSync, id: number, { version, state }: StoredState): void {
  const { changes } = db
    .prepare('UPDATE boards SET version = ?, state = ?, updated_at = ? WHERE id = ?')
    .run(version, state, new Date().toISOString(), id)
  if (!changes) throw noBoard()
}

export function renameBoard(db: DatabaseSync, id: number, name: string): void {
  const { changes } = db
    .prepare('UPDATE boards SET name = ?, updated_at = ? WHERE id = ?')
    .run(name, new Date().toISOString(), id)
  if (!changes) throw noBoard()
}

export function deleteBoard(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM boards WHERE id = ?').run(id)
}

export const noBoard = () => new Error('This board no longer exists.')
