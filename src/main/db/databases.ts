import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { getVersion, migrate, type Migrations } from './migrate'
import { cardsMigrations, userMigrations } from './migrations'

export interface Databases {
  cards: DatabaseSync
  user: DatabaseSync
  close(): void
}

export interface MigrationSets {
  cards: Migrations
  user: Migrations
}

export function openDatabases(
  folder: string,
  migrations: MigrationSets = { cards: cardsMigrations, user: userMigrations },
): Databases {
  mkdirSync(folder, { recursive: true })
  const cards = openDatabase(join(folder, 'cards.db'), migrations.cards)
  try {
    const user = openDatabase(join(folder, 'user.db'), migrations.user, (db, version) =>
      backup(db, join(folder, `user.v${version}.backup.db`)),
    )
    return {
      cards,
      user,
      close() {
        cards.close()
        user.close()
      },
    }
  } catch (error) {
    cards.close()
    throw error
  }
}

export function getDatabaseInfo(databases: Databases) {
  return {
    sqliteVersion: String(databases.user.prepare('SELECT sqlite_version() AS v').get()?.['v']),
    cardsDbVersion: getVersion(databases.cards),
    userDbVersion: getVersion(databases.user),
  }
}

function openDatabase(
  file: string,
  migrations: Migrations,
  beforeUpgrade?: (db: DatabaseSync, fromVersion: number) => void,
): DatabaseSync {
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    migrate(db, migrations, (version) => beforeUpgrade?.(db, version))
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function backup(db: DatabaseSync, target: string): void {
  // VACUUM INTO refuses to overwrite. A leftover copy here comes from an upgrade that failed,
  // so the live database is still at this version and is the better source.
  rmSync(target, { force: true })
  db.prepare('VACUUM INTO ?').run(target)
}
