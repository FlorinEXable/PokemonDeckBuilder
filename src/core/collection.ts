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

/**
 * Compares a deck with the collection. `owned` holds copies by card id, and `keyOf` gives equal keys
 * for printings of the same card. Owned copies count for every deck. Basic Energy is left out.
 */
export function findNeeds(
  deck: readonly DeckCard[],
  otherDecks: readonly NamedDeck[],
  owned: ReadonlyMap<string, number>,
  keyOf: (cardId: string) => string,
): CardNeed[] {
  const ownedByKey = new Map<string, number>()
  for (const [id, count] of owned) {
    ownedByKey.set(keyOf(id), (ownedByKey.get(keyOf(id)) ?? 0) + count)
  }
  const groups = new Map<string, DeckCard[]>()
  for (const card of groupDeck(deck).flatMap(({ cards }) => cards)) {
    if (isBasicEnergy(card)) continue
    const key = keyOf(card.id)
    groups.set(key, [...(groups.get(key) ?? []), card])
  }

  return [...groups].map(([key, cards]) => {
    const needed = countCards(cards)
    const have = ownedByKey.get(key) ?? 0
    const missing = Math.max(0, needed - have)
    const others = otherDecks.flatMap(({ name, cards }) => {
      const count = countCards(cards.filter((card) => keyOf(card.id) === key))
      return count ? [{ name, count }] : []
    })
    const wanted = others.reduce((sum, { count }) => sum + count, needed)
    return {
      name: cards[0]!.name,
      printings: spreadMissing(cards, owned, missing),
      needed,
      owned: have,
      missing,
      notStored: cards.some((card) => card.missing),
      otherDecks: others,
      shared: others.length > 0 && wanted > have,
    }
  })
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
