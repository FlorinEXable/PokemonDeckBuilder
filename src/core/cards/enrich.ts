import type { Card, CardIssue } from '../../shared/cards'
import { nameKey, numberKey } from './normalize'

/** A card from the second source, already translated to our set ids and spelling. */
export type ReferenceCard = Pick<
  Card,
  | 'setId'
  | 'number'
  | 'name'
  | 'category'
  | 'hp'
  | 'stage'
  | 'evolvesFrom'
  | 'mark'
  | 'effect'
  | 'attacks'
  | 'abilities'
  | 'weaknesses'
  | 'resistances'
  | 'tags'
>

export interface Correction {
  id: string
  set: Partial<Omit<Card, 'id' | 'setId'>>
  reason: string
}

export interface EnrichResult {
  cards: Card[]
  issues: CardIssue[]
  /** How many cards had each field filled in or replaced from another printing or source. */
  filled: Record<string, number>
}

/**
 * Completes cards from the second source and then applies our corrections, which always win.
 *
 * Checked against printed cards on 2026-12-22: the main source is right about regulation marks
 * and names, so those are only filled when missing. The second source is right about evolved
 * Pokémon that the main source calls Basic.
 */
export function enrichCards(
  input: readonly Card[],
  references: readonly ReferenceCard[],
  corrections: readonly Correction[],
): EnrichResult {
  const issues: CardIssue[] = []
  const filled: Record<string, number> = {}
  const count = (field: string) => (filled[field] = (filled[field] ?? 0) + 1)

  const findReference = referenceFinder(references)
  const samePrintings = groupBy(references, signature)
  const correctionById = new Map(corrections.map((correction) => [correction.id, correction]))

  const cards = input.map((original) => {
    const card = { ...original }
    const correction = correctionById.get(card.id)
    correctionById.delete(card.id)
    const own = findReference(card)
    const twins = samePrintings.get(signature(card)) ?? []
    const donors = own ? [own, ...twins] : twins

    if (own?.mark && own.mark !== card.mark) {
      if (!card.mark) {
        card.mark = own.mark
        count('mark')
      } else if (correction?.set.mark === undefined) {
        issues.push({
          kind: 'source-conflict',
          subject: card.id,
          message: `${card.name}: regulation mark is ${card.mark} or ${own.mark}; using ${card.mark}`,
        })
      }
    }

    if (card.category === 'Pokemon') {
      const stage = donors.find((donor) => donor.stage)?.stage
      if (stage && stage !== card.stage) {
        if (!card.stage || (card.stage === 'Basic' && stage.startsWith('Stage '))) {
          card.stage = stage
          count('stage')
        } else if (correction?.set.stage === undefined) {
          issues.push({
            kind: 'source-conflict',
            subject: card.id,
            message: `${card.name}: stage is ${card.stage} or ${stage}; using ${card.stage}`,
          })
        }
      }
      if (!card.evolvesFrom && card.stage !== 'Basic') {
        card.evolvesFrom = donors.find((donor) => donor.evolvesFrom)?.evolvesFrom ?? null
        if (card.evolvesFrom) count('evolvesFrom')
      }
      for (const field of ['weaknesses', 'resistances'] as const) {
        const values = donors.find((donor) => donor[field].length)?.[field]
        if (!card[field].length && values) {
          card[field] = values
          count(field)
        }
      }
      // Cards without a mark, such as My First Battle, are not playable, so they are not reported.
      const unconfirmed = !card.weaknesses.length && !donors.length && card.mark
      if (unconfirmed && !correction?.set.weaknesses) {
        issues.push({
          kind: 'missing-data',
          subject: card.id,
          message: `${card.name}: no Weakness, and no second source to confirm it`,
        })
      }
    } else if (!card.effect && card.energyType !== 'Basic') {
      const donor = donors.find((donor) => donor.effect)
      if (donor) {
        card.effect = donor.effect
        if (!card.attacks.length) card.attacks = donor.attacks
        count('effect')
      }
    }

    card.tags = [...new Set(donors.flatMap((donor) => donor.tags))]
    return correction ? { ...card, ...correction.set } : card
  })

  for (const id of correctionById.keys()) {
    issues.push({ kind: 'unused-correction', subject: id, message: `No card has the id ${id}` })
  }

  fillEvolutionsByName(cards, () => count('evolvesFrom'))
  for (const card of cards) card.tags = [...new Set([...ownTags(card), ...card.tags])]
  return { cards, issues, filled }
}

/** Tags that can be read from the card itself. */
export function ownTags(card: Card): string[] {
  const tags: string[] = []
  if (card.rarity === 'ACE SPEC Rare') tags.push('ACE SPEC')
  if (card.category !== 'Pokemon') return tags
  if (/ ex$/.test(card.name)) tags.push('ex')
  if (/^Mega .* ex$/.test(card.name)) tags.push('Mega')
  if (/ ex$|[ -](EX|GX|V|VMAX|VSTAR|V-UNION|LEGEND|BREAK)$|^Radiant /.test(card.name)) {
    tags.push('Rule Box')
  }
  return tags
}

/** Needs both to match: the second source has some wrong numbers, and promo sets repeat names. */
function referenceFinder(references: readonly ReferenceCard[]) {
  const key = (card: Pick<Card, 'setId' | 'number' | 'name'>) =>
    [card.setId, numberKey(card.number), nameKey(card.name)].join('|')
  const byKey = new Map(references.map((reference) => [key(reference), reference]))
  return (card: Card): ReferenceCard | undefined => byKey.get(key(card))
}

/** Equal for two printings of the same card. The text itself is worded differently per source. */
function signature(card: Pick<Card, 'category' | 'name' | 'hp' | 'attacks' | 'abilities'>): string {
  if (card.category !== 'Pokemon') return `${card.category}|${nameKey(card.name)}`
  const moves = [...card.attacks, ...card.abilities].map((move) => nameKey(move.name)).sort()
  return [card.category, nameKey(card.name), card.hp, ...moves].join('|')
}

/** Uses other printings of the same Pokémon, but only when they all agree. */
function fillEvolutionsByName(cards: readonly Card[], onFill: () => void): void {
  const known = new Map<string, Set<string>>()
  for (const card of cards) {
    if (!card.evolvesFrom) continue
    const values = known.get(card.name) ?? new Set()
    known.set(card.name, values.add(card.evolvesFrom))
  }
  for (const card of cards) {
    if (card.category !== 'Pokemon' || card.evolvesFrom || !card.stage || card.stage === 'Basic') {
      continue
    }
    const [value, ...others] = known.get(card.name) ?? []
    if (value === undefined || others.length) continue
    card.evolvesFrom = value
    onFill()
  }
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}
