import type { DatabaseSync } from 'node:sqlite'
import { MAX_OWNED, type OwnedCopies } from '../../shared/collection'
import { transaction, type SavedCard } from './decks'

/** By name. */
export function listOwned(db: DatabaseSync): OwnedCopies[] {
  return db
    .prepare(
      `SELECT card_id AS cardId, variant, count, name, set_name AS setName, set_code AS setCode,
              number
       FROM collection ORDER BY name COLLATE NOCASE, card_id, variant`,
    )
    .all() as unknown as OwnedCopies[]
}

/**
 * Adds copies, or removes them when `change` is negative. A change instead of a new count keeps quick
 * clicks from overwriting each other.
 */
export function changeOwned(
  db: DatabaseSync,
  card: SavedCard,
  variant: string,
  change: number,
): void {
  transaction(db, () => {
    const row = db
      .prepare('SELECT count FROM collection WHERE card_id = ? AND variant = ?')
      .get(card.id, variant)
    const count = Math.max(0, Math.min(Number(row?.['count'] ?? 0) + change, MAX_OWNED))
    if (count === 0) {
      db.prepare('DELETE FROM collection WHERE card_id = ? AND variant = ?').run(card.id, variant)
      return
    }
    db.prepare(
      `INSERT INTO collection (card_id, variant, count, name, set_name, set_code, number)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (card_id, variant) DO UPDATE SET
         count = excluded.count, name = excluded.name, set_name = excluded.set_name,
         set_code = excluded.set_code, number = excluded.number`,
    ).run(card.id, variant, count, card.name, card.setName, card.setCode, card.number)
  })
}
