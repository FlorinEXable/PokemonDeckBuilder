import type { Migrations } from './migrate'

/** Downloaded card data. This database can be deleted and rebuilt at any time. */
export const cardsMigrations: Migrations = [
  `CREATE TABLE meta (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;`,
  `CREATE TABLE sets (
     id           TEXT PRIMARY KEY,
     name         TEXT NOT NULL,
     series_id    TEXT NOT NULL,
     series_name  TEXT NOT NULL,
     live_code    TEXT,
     release_date TEXT,
     legal_from   TEXT,
     logo         TEXT,
     symbol       TEXT
   ) STRICT;

   CREATE TABLE cards (
     id           TEXT PRIMARY KEY,
     set_id       TEXT NOT NULL REFERENCES sets (id),
     number       TEXT NOT NULL,
     name         TEXT NOT NULL,
     category     TEXT NOT NULL,
     hp           INTEGER,
     stage        TEXT,
     evolves_from TEXT,
     retreat      INTEGER,
     mark         TEXT,
     rarity       TEXT,
     artist       TEXT,
     trainer_type TEXT,
     energy_type  TEXT,
     effect       TEXT,
     image        TEXT,
     content_hash TEXT NOT NULL,
     UNIQUE (set_id, number)
   ) STRICT;
   CREATE INDEX cards_by_name ON cards (name);

   CREATE TABLE attacks (
     card_id       TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     position      INTEGER NOT NULL,
     name          TEXT NOT NULL,
     cost          TEXT NOT NULL, -- JSON list of types
     damage        INTEGER,
     damage_symbol TEXT,
     effect        TEXT,
     PRIMARY KEY (card_id, position)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE abilities (
     card_id  TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     position INTEGER NOT NULL,
     name     TEXT NOT NULL,
     type     TEXT NOT NULL,
     effect   TEXT,
     PRIMARY KEY (card_id, position)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE card_types (
     card_id  TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     position INTEGER NOT NULL,
     type     TEXT NOT NULL,
     PRIMARY KEY (card_id, position)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE weaknesses (
     card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     type    TEXT NOT NULL,
     value   TEXT,
     PRIMARY KEY (card_id, type)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE resistances (
     card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     type    TEXT NOT NULL,
     value   TEXT,
     PRIMARY KEY (card_id, type)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE card_tags (
     card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     tag     TEXT NOT NULL,
     PRIMARY KEY (card_id, tag)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX card_tags_by_tag ON card_tags (tag);

   CREATE TABLE variants (
     card_id TEXT NOT NULL REFERENCES cards (id) ON DELETE CASCADE,
     variant TEXT NOT NULL,
     PRIMARY KEY (card_id, variant)
   ) STRICT, WITHOUT ROWID;

   CREATE VIRTUAL TABLE card_search USING fts5 (
     card_id UNINDEXED, name, attacks, abilities, effects,
     tokenize = 'unicode61 remove_diacritics 2'
   );`,
  `CREATE TABLE update_log (
     id      INTEGER PRIMARY KEY,
     summary TEXT NOT NULL -- UpdateSummary as JSON
   ) STRICT;`,
  // Not linked to `cards`, because a card update replaces that table and must keep the prices.
  `CREATE TABLE prices (
     card_id TEXT NOT NULL,
     variant TEXT NOT NULL,
     foil    TEXT NOT NULL, -- empty for the plain foil
     stamp   TEXT NOT NULL, -- empty without a stamp
     cents   INTEGER CHECK (cents > 0), -- euro cents, NULL when unknown
     date    TEXT, -- YYYY-MM-DD, of the source's figure
     PRIMARY KEY (card_id, variant, foil, stamp)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE price_checks (
     card_id    TEXT PRIMARY KEY,
     checked_at TEXT NOT NULL -- ISO date and time
   ) STRICT, WITHOUT ROWID;`,
]

/** The user's own data. Card updates must never touch this database. */
export const userMigrations: Migrations = [
  `CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   ) STRICT;`,
  // Card ids point to the other database. The copied columns keep a deck readable without it.
  `CREATE TABLE decks (
     id         INTEGER PRIMARY KEY,
     name       TEXT NOT NULL,
     format     TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   ) STRICT;

   CREATE TABLE deck_cards (
     deck_id  INTEGER NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
     card_id  TEXT NOT NULL,
     count    INTEGER NOT NULL CHECK (count > 0),
     name     TEXT NOT NULL,
     set_name TEXT NOT NULL,
     set_code TEXT,
     number   TEXT NOT NULL,
     PRIMARY KEY (deck_id, card_id)
   ) STRICT, WITHOUT ROWID;`,
  `CREATE TABLE deck_versions (
     id         INTEGER PRIMARY KEY,
     deck_id    INTEGER NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
     name       TEXT NOT NULL,
     created_at TEXT NOT NULL
   ) STRICT;
   CREATE INDEX deck_versions_by_deck ON deck_versions (deck_id);

   CREATE TABLE deck_version_cards (
     version_id INTEGER NOT NULL REFERENCES deck_versions (id) ON DELETE CASCADE,
     card_id    TEXT NOT NULL,
     count      INTEGER NOT NULL CHECK (count > 0),
     name       TEXT NOT NULL,
     set_name   TEXT NOT NULL,
     set_code   TEXT,
     number     TEXT NOT NULL,
     PRIMARY KEY (version_id, card_id)
   ) STRICT, WITHOUT ROWID;`,
  `CREATE TABLE format_overrides (
     format    TEXT NOT NULL,
     from_date TEXT NOT NULL,
     marks     TEXT NOT NULL, -- JSON list
     PRIMARY KEY (format, from_date)
   ) STRICT, WITHOUT ROWID;`,
  // Opposing decks belong to no deck of the user. Plans, notes and games belong to a pair of both.
  `CREATE TABLE opponents (
     id         INTEGER PRIMARY KEY,
     name       TEXT NOT NULL,
     created_at TEXT NOT NULL
   ) STRICT;

   CREATE TABLE opponent_cards (
     opponent_id INTEGER NOT NULL REFERENCES opponents (id) ON DELETE CASCADE,
     card_id     TEXT NOT NULL,
     count       INTEGER NOT NULL CHECK (count > 0),
     name        TEXT NOT NULL,
     set_name    TEXT NOT NULL,
     set_code    TEXT,
     number      TEXT NOT NULL,
     PRIMARY KEY (opponent_id, card_id)
   ) STRICT, WITHOUT ROWID;

   CREATE TABLE matchups (
     deck_id     INTEGER NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
     opponent_id INTEGER NOT NULL REFERENCES opponents (id) ON DELETE CASCADE,
     plan        TEXT NOT NULL,
     notes       TEXT NOT NULL,
     PRIMARY KEY (deck_id, opponent_id)
   ) STRICT;
   CREATE INDEX matchups_by_opponent ON matchups (opponent_id);

   CREATE TABLE games (
     id          INTEGER PRIMARY KEY,
     deck_id     INTEGER NOT NULL REFERENCES decks (id) ON DELETE CASCADE,
     opponent_id INTEGER NOT NULL REFERENCES opponents (id) ON DELETE CASCADE,
     played_on   TEXT NOT NULL, -- YYYY-MM-DD
     result      TEXT NOT NULL CHECK (result IN ('win', 'loss', 'tie')),
     went_first  INTEGER CHECK (went_first IN (0, 1)), -- NULL when not entered
     note        TEXT NOT NULL
   ) STRICT;
   CREATE INDEX games_by_matchup ON games (deck_id, opponent_id);
   CREATE INDEX games_by_opponent ON games (opponent_id);`,
  `CREATE TABLE collection (
     card_id  TEXT NOT NULL,
     variant  TEXT NOT NULL,
     count    INTEGER NOT NULL CHECK (count > 0),
     name     TEXT NOT NULL,
     set_name TEXT NOT NULL,
     set_code TEXT,
     number   TEXT NOT NULL,
     PRIMARY KEY (card_id, variant)
   ) STRICT, WITHOUT ROWID;`,
  `CREATE TABLE boards (
     id         INTEGER PRIMARY KEY,
     name       TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     version    INTEGER NOT NULL, -- which form the state has
     state      TEXT NOT NULL -- Board as JSON, with a copy of both card lists
   ) STRICT;`,
  // The banlist stays as it was written, so that it also bans printings that are released later.
  `CREATE TABLE rule_sets (
     id         INTEGER PRIMARY KEY,
     name       TEXT NOT NULL,
     banlist    TEXT NOT NULL,
     active     INTEGER NOT NULL CHECK (active IN (0, 1)), -- 1 for the one in use
     created_at TEXT NOT NULL
   ) STRICT;`,
]
