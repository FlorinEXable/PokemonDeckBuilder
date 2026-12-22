import type { Migrations } from './migrate'

/** Downloaded card data. This database can be deleted and rebuilt at any time. */
export const cardsMigrations: Migrations = [
  `CREATE TABLE meta (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;`,
]

/** The user's own data. Card updates must never touch this database. */
export const userMigrations: Migrations = [
  `CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;`,
]
