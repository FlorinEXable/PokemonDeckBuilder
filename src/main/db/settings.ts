import type { DatabaseSync } from 'node:sqlite'
import type { SettingKey as SharedKey } from '../../shared/api'

/** The interface cannot read or write the picture folders as settings. */
type SettingKey = SharedKey | 'imageFolder' | 'oldImageFolders'

export function getSetting(db: DatabaseSync, key: SettingKey): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  return row ? String(row['value']) : null
}

export function setSetting(db: DatabaseSync, key: SettingKey, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  ).run(key, value)
}
