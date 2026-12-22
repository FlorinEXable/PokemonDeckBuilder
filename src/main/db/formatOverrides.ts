import type { DatabaseSync } from 'node:sqlite'
import type { RuleChange } from '../../shared/legality'

/** The user's own rule changes, oldest first. */
export function listRuleChanges(db: DatabaseSync, format: string): RuleChange[] {
  return db
    .prepare('SELECT from_date, marks FROM format_overrides WHERE format = ? ORDER BY from_date')
    .all(format)
    .map((row) => ({
      from: String(row['from_date']),
      marks: JSON.parse(String(row['marks'])) as string[],
    }))
}

export function saveRuleChange(db: DatabaseSync, format: string, change: RuleChange): void {
  db.prepare(
    `INSERT INTO format_overrides (format, from_date, marks) VALUES (?, ?, ?)
     ON CONFLICT (format, from_date) DO UPDATE SET marks = excluded.marks`,
  ).run(format, change.from, JSON.stringify(change.marks))
}

export function deleteRuleChange(db: DatabaseSync, format: string, from: string): void {
  db.prepare('DELETE FROM format_overrides WHERE format = ? AND from_date = ?').run(format, from)
}
