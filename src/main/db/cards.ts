import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { searchText } from '../../core/cards/normalize'
import type { UpdateSummary } from '../../shared/api'
import type { Card, CardSet } from '../../shared/cards'

/** Replaces all card data and logs the update in one step. If anything fails, the old cards stay. */
export function saveCards(
  db: DatabaseSync,
  data: { sets: readonly CardSet[]; cards: readonly Card[] },
  summary: UpdateSummary,
): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    // Deleting cards also empties the tables that belong to them, except the search index.
    db.exec('DELETE FROM card_search; DELETE FROM cards; DELETE FROM sets;')
    insertSets(db, data.sets)
    insertCards(db, data.cards)
    // The prices of the other cards stay.
    db.exec(`
      DELETE FROM prices WHERE card_id NOT IN (SELECT id FROM cards);
      DELETE FROM price_checks WHERE card_id NOT IN (SELECT id FROM cards);
    `)
    db.prepare('INSERT INTO update_log (summary) VALUES (?)').run(JSON.stringify(summary))
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/** Changes when anything about the card changes. The main source has no usable update date. */
export function contentHash(card: Card): string {
  const sorted = Object.entries(card).sort(([a], [b]) => (a < b ? -1 : 1))
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex')
}

function insertSets(db: DatabaseSync, sets: readonly CardSet[]): void {
  const insert = db.prepare(
    `INSERT INTO sets
       (id, name, series_id, series_name, live_code, release_date, legal_from, logo, symbol)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const set of sets) {
    insert.run(
      set.id,
      set.name,
      set.seriesId,
      set.seriesName,
      set.liveCode,
      set.releaseDate,
      set.legalFrom,
      set.logo,
      set.symbol,
    )
  }
}

function insertCards(db: DatabaseSync, cards: readonly Card[]): void {
  const insertCard = db.prepare(
    `INSERT INTO cards
       (id, set_id, number, name, category, hp, stage, evolves_from, retreat, mark, rarity,
        artist, trainer_type, energy_type, effect, image, content_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertAttack = db.prepare(
    `INSERT INTO attacks (card_id, position, name, cost, damage, damage_symbol, effect)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
  const insertAbility = db.prepare(
    'INSERT INTO abilities (card_id, position, name, type, effect) VALUES (?, ?, ?, ?, ?)',
  )
  const insertType = db.prepare('INSERT INTO card_types (card_id, position, type) VALUES (?, ?, ?)')
  const insertWeakness = db.prepare(
    'INSERT INTO weaknesses (card_id, type, value) VALUES (?, ?, ?)',
  )
  const insertResistance = db.prepare(
    'INSERT INTO resistances (card_id, type, value) VALUES (?, ?, ?)',
  )
  const insertTag = db.prepare('INSERT INTO card_tags (card_id, tag) VALUES (?, ?)')
  const insertVariant = db.prepare('INSERT INTO variants (card_id, variant) VALUES (?, ?)')
  const insertSearch = db.prepare(
    `INSERT INTO card_search (card_id, name, attacks, abilities, effects) VALUES (?, ?, ?, ?, ?)`,
  )

  for (const card of cards) {
    insertCard.run(
      card.id,
      card.setId,
      card.number,
      card.name,
      card.category,
      card.hp,
      card.stage,
      card.evolvesFrom,
      card.retreat,
      card.mark,
      card.rarity,
      card.artist,
      card.trainerType,
      card.energyType,
      card.effect,
      card.image,
      contentHash(card),
    )
    card.attacks.forEach((attack, position) =>
      insertAttack.run(
        card.id,
        position,
        attack.name,
        JSON.stringify(attack.cost),
        attack.damage,
        attack.damageSymbol,
        attack.effect,
      ),
    )
    card.abilities.forEach((ability, position) =>
      insertAbility.run(card.id, position, ability.name, ability.type, ability.effect),
    )
    card.types.forEach((type, position) => insertType.run(card.id, position, type))
    for (const { type, value } of card.weaknesses) insertWeakness.run(card.id, type, value)
    for (const { type, value } of card.resistances) insertResistance.run(card.id, type, value)
    for (const tag of card.tags) insertTag.run(card.id, tag)
    for (const variant of card.variants) insertVariant.run(card.id, variant)

    const effects = [card, ...card.abilities, ...card.attacks].map((part) => part.effect)
    insertSearch.run(
      card.id,
      card.name,
      card.attacks.map((attack) => attack.name).join('\n'),
      card.abilities.map((ability) => ability.name).join('\n'),
      searchText(effects.filter(Boolean).join('\n')),
    )
  }
}
