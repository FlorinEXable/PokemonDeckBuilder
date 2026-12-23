import type { DatabaseSync } from 'node:sqlite'
import type { RuleSet } from '../../shared/ruleSets'
import { transaction } from './decks'

/** In alphabetical order. */
export function listRuleSets(db: DatabaseSync): RuleSet[] {
  return db
    .prepare('SELECT id, name, banlist, active FROM rule_sets ORDER BY name COLLATE NOCASE, id')
    .all()
    .map((row) => ({
      id: Number(row['id']),
      name: String(row['name']),
      banlist: String(row['banlist']),
      active: row['active'] === 1,
    }))
}

/** Returns the id. */
export function createRuleSet(db: DatabaseSync, name: string, banlist: string): number {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO rule_sets (name, banlist, active, created_at) VALUES (?, ?, 0, ?)')
    .run(name, banlist, new Date().toISOString())
  return Number(lastInsertRowid)
}

export function updateRuleSet(db: DatabaseSync, id: number, name: string, banlist: string): void {
  const { changes } = db
    .prepare('UPDATE rule_sets SET name = ?, banlist = ? WHERE id = ?')
    .run(name, banlist, id)
  if (!changes) throw noRuleSet()
}

export function deleteRuleSet(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM rule_sets WHERE id = ?').run(id)
}

/** Null returns to Standard. */
export function chooseRuleSet(db: DatabaseSync, id: number | null): void {
  transaction(db, () => {
    db.prepare('UPDATE rule_sets SET active = 0').run()
    if (id === null) return
    const { changes } = db.prepare('UPDATE rule_sets SET active = 1 WHERE id = ?').run(id)
    if (!changes) throw noRuleSet()
  })
}

const noRuleSet = () => new Error('These rules no longer exist.')
