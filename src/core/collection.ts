import { VARIANTS, type CardNeed } from '../shared/collection'
import type { DeckCard } from '../shared/decks'
import { basicEnergyType } from './cards/normalize'
import { countCards, groupDeck } from './deck'

/**
 * The variants the user can count, in order. A card without any in the card data can still be owned,
 * and owned copies stay visible when an update no longer lists their variant.
 */
export function countableVariants(stored: readonly string[], owned: readonly string[]): string[] {
  return sortVariants([...new Set([...(stored.length ? stored : ['normal']), ...owned])])
}

/** In the usual order, followed by any the app does not know. */
export function sortVariants(variants: readonly string[]): string[] {
  const place = (variant: string) => {
    const known = VARIANTS.indexOf(variant)
    return known < 0 ? VARIANTS.length : known
  }
  return [...variants].sort((a, b) => place(a) - place(b))
}

export interface NamedDeck {
  name: string
  cards: readonly DeckCard[]
}

/** The name is enough, also after it left the card data. */
const isBasicEnergy = (card: DeckCard) =>
  card.kind === 'Basic Energy' || (card.missing && basicEnergyType(card.name) !== null)

export interface CardGroups {
  /** Equal for printings of the same card, by card id. Without cards that are not stored. */
  sameCard: ReadonlyMap<string, string>
  /** Printings that the format refuses, so that they cannot stand in for another printing. */
  refused: ReadonlySet<string>
}

/**
 * Compares a deck with the collection. `owned` holds copies by card id. Owned copies count for every
 * deck. Basic Energy is left out.
 */
export function findNeeds(
  deck: readonly DeckCard[],
  otherDecks: readonly NamedDeck[],
  owned: ReadonlyMap<string, number>,
  { sameCard, refused }: CardGroups,
): CardNeed[] {
  const keyOf = (id: string) => sameCard.get(id) ?? `id ${id}`
  /** Copies that can be used as any printing of the card. */
  const ownedByKey = new Map<string, number>()
  for (const [id, count] of owned) {
    if (!refused.has(id)) add(ownedByKey, keyOf(id), count)
  }
  /** Copies that can be used for these cards, which are all the same card. */
  const countOwned = (key: string, cards: readonly DeckCard[]) => {
    const wanted = new Map<string, number>()
    for (const { id, count } of cards) if (refused.has(id)) add(wanted, id, count)
    return [...wanted].reduce(
      (sum, [id, count]) => sum + Math.min(count, owned.get(id) ?? 0),
      ownedByKey.get(key) ?? 0,
    )
  }
  const others = otherDecks.map(({ name, cards }) => ({ name, groups: groupBy(cards, keyOf) }))
  const inOrder = groupDeck(deck).flatMap(({ cards }) => cards)
  const groups = groupBy(
    inOrder.filter((card) => !isBasicEnergy(card)),
    keyOf,
  )

  return [...groups].map(([key, cards]) => {
    const needed = countCards(cards)
    const have = countOwned(key, cards)
    const missing = Math.max(0, needed - have)
    const users = others.flatMap(({ name, groups }) => {
      const cards = groups.get(key)
      return cards ? [{ name, cards }] : []
    })
    const everywhere = [...cards, ...users.flatMap(({ cards }) => cards)]
    return {
      name: cards[0]!.name,
      printings: spreadMissing(cards, owned, missing),
      needed,
      owned: have,
      missing,
      notStored: cards.some((card) => card.missing),
      otherDecks: users.map(({ name, cards }) => ({ name, count: countCards(cards) })),
      shared: users.length > 0 && countCards(everywhere) > countOwned(key, everywhere),
    }
  })
}

function add(counts: Map<string, number>, key: string, count: number): void {
  counts.set(key, (counts.get(key) ?? 0) + count)
}

function groupBy(
  cards: readonly DeckCard[],
  keyOf: (cardId: string) => string,
): Map<string, DeckCard[]> {
  const groups = new Map<string, DeckCard[]>()
  for (const card of cards) {
    const key = keyOf(card.id)
    const group = groups.get(key)
    if (group) group.push(card)
    else groups.set(key, [card])
  }
  return groups
}

/** Says which printings are missing: those the user lacks, less what spare copies of others cover. */
function spreadMissing(
  cards: readonly DeckCard[],
  owned: ReadonlyMap<string, number>,
  missing: number,
): CardNeed['printings'] {
  let left = missing
  return cards.map(({ id, setName, setCode, number, count }) => {
    const lacking = Math.min(left, Math.max(0, count - (owned.get(id) ?? 0)))
    left -= lacking
    return { id, setName, setCode, number, missing: lacking }
  })
}
