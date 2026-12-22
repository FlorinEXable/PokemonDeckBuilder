import type { DatabaseSync } from 'node:sqlite'

/**
 * SQL scripts in order. Script N moves a database from version N to N + 1.
 * Never edit a script that has been released: add a new one.
 */
export type Migrations = readonly string[]

export function getVersion(db: DatabaseSync): number {
  return Number(db.prepare('PRAGMA user_version').get()?.['user_version'] ?? 0)
}

/**
 * Brings a database up to date. All pending scripts succeed together or none apply.
 * `beforeUpgrade` runs only when a database that already holds data is about to change.
 */
export function migrate(
  db: DatabaseSync,
  migrations: Migrations,
  beforeUpgrade?: (fromVersion: number) => void,
): void {
  const current = getVersion(db)
  if (current > migrations.length) {
    throw new Error(
      `This data was saved by a newer version of the app (data version ${current}, ` +
        `this app supports ${migrations.length}). Please update the app.`,
    )
  }
  if (current === migrations.length) return
  if (current > 0) beforeUpgrade?.(current)

  db.exec('BEGIN IMMEDIATE')
  try {
    for (const sql of migrations.slice(current)) db.exec(sql)
    db.exec(`PRAGMA user_version = ${migrations.length}`)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
