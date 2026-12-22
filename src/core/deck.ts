import { CARD_KINDS } from '../shared/browse'
import type { DeckCard } from '../shared/decks'
import { basicEnergyType } from './cards/normalize'

export const DECK_SIZE = 60

export interface DeckGroup {
  /** One of CARD_KINDS or another stored kind. Null for cards that are missing from the card data. */
  kind: string | null
  count: number
  cards: DeckCard[]
}

export function countCards(cards: readonly DeckCard[]): number {
  return cards.reduce((total, card) => total + card.count, 0)
}

/** Whether a card left the card data and its name does not tell what it was, as for Basic Energy. */
export const isUnknown = (card: DeckCard) => card.missing && !basicEnergyType(card.name)

/** Splits a deck by kind of card, each sorted by name. Changing a count never moves a card. */
export function groupDeck(cards: readonly DeckCard[]): DeckGroup[] {
  const groups = new Map<string | null, DeckCard[]>()
  for (const card of cards) {
    const kind = card.missing ? null : card.kind
    groups.set(kind, [...(groups.get(kind) ?? []), card])
  }
  const place = (kind: string | null) => {
    if (kind === null) return CARD_KINDS.length + 1
    const known = CARD_KINDS.indexOf(kind)
    return known < 0 ? CARD_KINDS.length : known
  }
  return [...groups]
    .sort(([a], [b]) => place(a) - place(b))
    .map(([kind, members]) => ({
      kind,
      count: countCards(members),
      cards: members.sort(
        (a, b) =>
          a.name.localeCompare(b.name, 'en') ||
          a.setName.localeCompare(b.setName, 'en') ||
          a.number.localeCompare(b.number, 'en', { numeric: true }),
      ),
    }))
}
