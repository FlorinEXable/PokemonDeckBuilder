import type { DatabaseSync } from 'node:sqlite'
import type { PriceStatus, PriceVersion } from '../../shared/prices'
import { transaction } from './decks'

export interface CardPrices {
  cardId: string
  versions: readonly PriceVersion[]
}

/**
 * Replaces the prices of cards. When the source no longer has a figure for a version, the last known
 * price stays with its own date. Skips cards that a card update removed during the download.
 */
export function savePrices(
  db: DatabaseSync,
  cards: readonly CardPrices[],
  checkedAt: string,
): void {
  const find = db.prepare('SELECT 1 FROM cards WHERE id = ?')
  const prune = db.prepare(
    `DELETE FROM prices WHERE card_id = ? AND json_array(variant, foil, stamp) NOT IN
       (SELECT json_array(value ->> 'variant', value ->> 'foil', value ->> 'stamp')
        FROM json_each(?))`,
  )
  const insert = db.prepare(
    `INSERT INTO prices (card_id, variant, foil, stamp, cents, date) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (card_id, variant, foil, stamp) DO UPDATE SET
       cents = excluded.cents, date = excluded.date WHERE excluded.cents IS NOT NULL`,
  )
  const check = db.prepare(
    `INSERT INTO price_checks (card_id, checked_at) VALUES (?, ?)
     ON CONFLICT (card_id) DO UPDATE SET checked_at = excluded.checked_at`,
  )
  transaction(db, () => {
    for (const { cardId, versions } of cards) {
      if (!find.get(cardId)) continue
      // An answer without any version is a gap in the source, not a card without versions.
      if (versions.length) prune.run(cardId, JSON.stringify(versions))
      for (const { variant, foil, stamp, price } of versions) {
        insert.run(cardId, variant, foil, stamp, price?.cents ?? null, price?.date ?? null)
      }
      check.run(cardId, checkedAt)
    }
  })
}

/** Cards not checked since `after`: first those never checked, newest sets first, then the oldest. */
export function getCardsToPrice(db: DatabaseSync, after: string, now: string): string[] {
  return db
    .prepare(
      `SELECT cards.id FROM cards JOIN sets ON sets.id = set_id
         LEFT JOIN price_checks ON card_id = cards.id
       -- A date in the future comes from a clock that was wrong.
       WHERE checked_at IS NULL OR checked_at <= ? OR checked_at > ?
       ORDER BY checked_at NULLS FIRST, release_date DESC NULLS LAST, cards.id`,
    )
    .all(after, now)
    .map((row) => String(row['id']))
}

/** By card id. A card that was never checked has no entry; one without prices has an empty list. */
export function getPrices(db: DatabaseSync, ids: readonly string[]): Map<string, PriceVersion[]> {
  const rows = db
    .prepare(
      `SELECT price_checks.card_id AS id, variant, foil, stamp, cents, date
       FROM price_checks LEFT JOIN prices ON prices.card_id = price_checks.card_id
       WHERE price_checks.card_id IN (SELECT value FROM json_each(?))
       ORDER BY price_checks.card_id, variant, foil, stamp`,
    )
    .all(JSON.stringify(ids)) as unknown as {
    id: string
    variant: string | null
    foil: string
    stamp: string
    cents: number | null
    date: string | null
  }[]
  const prices = new Map<string, PriceVersion[]>()
  for (const { id, variant, foil, stamp, cents, date } of rows) {
    const list = prices.get(id) ?? []
    prices.set(id, list)
    if (variant === null) continue
    const price = cents !== null && date !== null ? { cents, date } : null
    list.push({ variant, foil, stamp, price })
  }
  return prices
}

export function hasPrices(db: DatabaseSync): boolean {
  return db.prepare('SELECT 1 FROM price_checks LIMIT 1').get() !== undefined
}

export function getPriceCounts(db: DatabaseSync): Omit<PriceStatus, 'downloading'> {
  const { cards, priced, first, last } = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards) AS cards, COUNT(DISTINCT card_id) AS priced,
              MIN(date) AS first, MAX(date) AS last
       FROM prices WHERE cents IS NOT NULL`,
    )
    .get() as { cards: number; priced: number; first: string | null; last: string | null }
  return { cards, priced, dates: first && last ? { from: first, to: last } : null }
}
