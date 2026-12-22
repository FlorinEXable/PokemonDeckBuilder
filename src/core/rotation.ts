import type { DeckCard, DeckUpdate, RotationWarning } from '../shared/decks'
import type { Format, Legality, RuleChange } from '../shared/legality'
import { describeCard } from './deckRules'
import { periodOn } from './legality'

/** Tells the legality of a card under other rules. Undefined when the card is not stored. */
export type CardCheck = (cardId: string) => Legality | undefined

/** Adds rule changes to a format. A change replaces a period that starts on the same date. */
export function addRuleChanges(format: Format, changes: readonly RuleChange[]): Format {
  const dates = new Set(changes.map(({ from }) => from))
  return {
    ...format,
    periods: [
      ...format.periods.filter(({ from }) => !dates.has(from)),
      // Changing the marks does not end a ban.
      ...changes.map(({ from, marks }) => ({
        from,
        marks,
        banned: periodOn(format, from)?.banned ?? [],
      })),
    ].sort((a, b) => a.from.localeCompare(b.from)),
  }
}

/** The cards that can be played now, or soon, but not under other rules. */
export function findLostCards<T extends DeckCard>(cards: readonly T[], check: CardCheck): T[] {
  return cards.filter((card) => {
    const then = check(card.id)?.status
    if (card.missing || !then) return false
    return card.legality.status === 'legal' ? then !== 'legal' : isLostWhileWaiting(card, then)
  })
}

const isLostWhileWaiting = (card: DeckCard, then: Legality['status']) =>
  card.legality.status === 'not-yet-legal' && then === 'not-legal'

/** What each coming rule change takes from a deck. Every card is listed once, at the first change. */
export function findRotationWarnings(
  cards: readonly DeckCard[],
  coming: readonly { from: string; check: CardCheck }[],
): RotationWarning[] {
  let left = cards
  return coming.flatMap(({ from, check }) => {
    const lost = findLostCards(left, check)
    if (!lost.length) return []
    left = left.filter((card) => !lost.includes(card))
    return [{ from, cards: lost.map(describeCard) }]
  })
}

/** The cards of a deck before or after a card update. */
export interface DeckSnapshot {
  id: number
  name: string
  cards: (DeckCard & { hash: string | undefined })[]
}

/** Lists the decks with cards that a card update changed. Ignores edits made to a deck meanwhile. */
export function compareDecks(
  before: readonly DeckSnapshot[],
  after: readonly DeckSnapshot[],
): DeckUpdate[] {
  const old = new Map(before.map((deck) => [deck.id, deck]))
  return after.flatMap(({ id, name, cards }) => {
    const previous = new Map(old.get(id)?.cards.map((card) => [card.id, card]))
    const changes = cards.flatMap((card) => {
      const last = previous.get(card.id)
      const change = last && describeChange(last, card)
      return change ? [`${describeCard(card)} ${change}`] : []
    })
    return changes.length ? [{ id, name, changes }] : []
  })
}

function describeChange(
  before: DeckSnapshot['cards'][number],
  after: DeckSnapshot['cards'][number],
): string | null {
  if (before.missing !== after.missing) {
    return after.missing ? 'is no longer in the card data' : 'is back in the card data'
  }
  if (before.legality.status !== after.legality.status) {
    return {
      legal: 'is now legal',
      'not-yet-legal': 'is not legal yet',
      'not-legal': 'is no longer legal',
    }[after.legality.status]
  }
  return before.hash === after.hash ? null : 'has new details'
}
