import type { Card, CardIssue } from '../../shared/cards'
import { ENERGY_CODES } from './normalize'

export interface ExpectedSet {
  id: string
  name: string
  /** Whether this app version has the set in its mapping table. */
  known: boolean
  cards: number
}

const TRAINER_TYPES = ['Item', 'Supporter', 'Stadium', 'Tool']
const MINIMUM_SHARE = 0.95

/**
 * Throws when the download cannot be trusted as a whole. Returns smaller problems, so one odd
 * card never blocks a new set.
 */
export function checkCards(
  cards: readonly Card[],
  sets: readonly ExpectedSet[],
  knownMarks: readonly string[],
): CardIssue[] {
  const issues: CardIssue[] = []
  const perSet = new Map<string, number>()
  const ids = new Set<string>()
  for (const card of cards) {
    if (ids.has(card.id)) throw new Error(`The download contains card ${card.id} twice.`)
    ids.add(card.id)
    perSet.set(card.setId, (perSet.get(card.setId) ?? 0) + 1)
    issues.push(...checkCard(card, knownMarks))
  }

  let expected = 0
  let found = 0
  for (const set of sets) {
    const count = perSet.get(set.id) ?? 0
    if (set.known && count === 0) throw new Error(`The download has no cards for ${set.name}.`)
    if (!set.known) {
      issues.push({
        kind: 'unknown-set',
        subject: set.id,
        message: `${set.name} is new to this app version, so Ancient, Future and Tera may be missing`,
      })
    }
    if (count < set.cards) {
      issues.push({
        kind: 'incomplete-set',
        subject: set.id,
        message: `${set.name} has ${count} of ${set.cards} cards`,
      })
    }
    // A set that was only just announced may still be empty.
    if (set.known) {
      expected += set.cards
      found += Math.min(count, set.cards)
    }
  }
  if (found < expected * MINIMUM_SHARE) {
    throw new Error(`The download is incomplete: ${found} of ${expected} cards.`)
  }
  return issues
}

function checkCard(card: Card, knownMarks: readonly string[]): CardIssue[] {
  const issues: CardIssue[] = []
  const report = (kind: CardIssue['kind'], problem: string) =>
    issues.push({ kind, subject: card.id, message: `${card.name}: ${problem}` })
  const unknown = (problem: string) => report('unknown-value', `unknown ${problem}`)
  const missing = (field: string) => report('missing-data', `no ${field}`)

  if (card.mark && !knownMarks.includes(card.mark)) unknown(`regulation mark ${card.mark}`)
  const types = [
    ...card.types,
    ...card.attacks.flatMap((attack) => attack.cost),
    ...[...card.weaknesses, ...card.resistances].map((modifier) => modifier.type),
  ]
  for (const type of new Set(types)) if (!(type in ENERGY_CODES)) unknown(`type ${type}`)
  for (const attack of card.attacks) {
    if (attack.damage === null && attack.damageSymbol) unknown(`damage ${attack.damageSymbol}`)
  }

  if (card.category === 'Pokemon') {
    if (!card.hp) missing('HP')
    if (!card.types.length) missing('type')
    if (!card.stage) missing('stage')
    else if (card.stage.startsWith('Stage ') && !card.evolvesFrom) missing('"evolves from"')
  } else if (card.category === 'Trainer') {
    if (!card.trainerType) missing('Trainer type')
    else if (!TRAINER_TYPES.includes(card.trainerType)) unknown(`Trainer type ${card.trainerType}`)
    if (!card.effect) missing('effect text')
  } else if (card.energyType === 'Special') {
    if (!card.effect) missing('effect text')
    if (!card.types.length) missing('type of Energy it provides')
  }
  return issues
}
