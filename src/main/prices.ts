import type { CardGroups } from '../core/collection'
import { addPrices, groupPrices, printingPrice } from '../core/prices'
import type { CardNeed } from '../shared/collection'
import type { DeckCard } from '../shared/decks'
import type { DeckPrice, NeedsPrice, Price, VariantPrice } from '../shared/prices'
import type { Databases } from './db/databases'
import type { SavedCard } from './db/decks'
import { getPrices, hasPrices } from './db/prices'

interface CardData {
  list: (ids: string[]) => SavedCard[]
  getVariants: (id: string) => string[]
  getCardGroups: () => CardGroups
}

/** Prices cards, decks and missing cards with what was downloaded last. */
export function createPriceStore(db: Databases['cards'], cards: CardData) {
  /** Null when the prices of this card were never downloaded. */
  function getCard(id: string): VariantPrice[] | null {
    const versions = getPrices(db, [id]).get(id)
    return versions ? groupPrices(versions, cards.getVariants(id)) : null
  }

  /** Looks up printings, and the cheapest printing of the same card. */
  function open(ids: readonly string[]) {
    const { sameCard, refused } = cards.getCardGroups()
    const wanted = new Set(ids.map((id) => sameCard.get(id)))
    const groups = new Map<string, string[]>()
    for (const [id, key] of sameCard) {
      if (!wanted.has(key) || refused.has(id)) continue
      const group = groups.get(key)
      if (group) group.push(id)
      else groups.set(key, [id])
    }
    const stored = getPrices(db, [...new Set([...ids, ...[...groups.values()].flat()])])
    const priceOf = (id: string) => printingPrice(stored.get(id) ?? [])

    /** A refused printing is used only when no other one has a price. */
    function findCheapest(id: string): { id: string; price: Price } | null {
      const key = sameCard.get(id)
      const group = (key !== undefined && groups.get(key)) || []
      // The printing itself comes first, so that it wins over others at the same price.
      const own = group.includes(id) ? [id] : []
      let best: { id: string; price: Price } | null = null
      for (const other of [...own, ...group]) {
        const price = priceOf(other)
        if (price && (!best || price.cents < best.price.cents)) best = { id: other, price }
      }
      const itself = priceOf(id)
      return best ?? (itself && { id, price: itself })
    }
    return { priceOf, findCheapest }
  }

  /** Null before the first download. */
  function getDeck(deck: readonly DeckCard[]): DeckPrice | null {
    if (!hasPrices(db)) return null
    const { priceOf, findCheapest } = open(deck.map(({ id }) => id))
    return {
      listed: addPrices(deck.map((card) => ({ ...card, price: priceOf(card.id) }))),
      cheapest: addPrices(
        deck.map((card) => ({ ...card, price: findCheapest(card.id)?.price ?? null })),
      ),
    }
  }

  /** The missing copies of a deck. Null before the first download. */
  function getNeeds(needs: readonly CardNeed[]): NeedsPrice | null {
    if (!hasPrices(db)) return null
    const lacking = needs.filter(({ missing }) => missing > 0)
    const { priceOf, findCheapest } = open(
      lacking.flatMap(({ printings }) => printings.map(({ id }) => id)),
    )
    const listed = ({ name, printings }: CardNeed) =>
      printings.map(({ id, missing }) => ({ name, count: missing, price: priceOf(id) }))
    // All printings of a need are the same card.
    const cheapest = new Map(lacking.map((need) => [need, findCheapest(need.printings[0]!.id)]))
    const found = [...cheapest.values()].flatMap((best) => (best ? [best.id] : []))
    const printings = new Map(cards.list(found).map((card) => [card.id, card]))
    return {
      listed: addPrices(lacking.flatMap(listed)),
      cheapest: addPrices(
        lacking.map((need) => ({
          name: need.name,
          count: need.missing,
          price: cheapest.get(need)?.price ?? null,
        })),
      ),
      cards: needs.map((need) => {
        if (need.missing === 0) return null
        const best = cheapest.get(need)
        const printing = best && printings.get(best.id)
        return {
          listed: addPrices(listed(need)),
          cheapest: printing
            ? {
                setName: printing.setName,
                setCode: printing.setCode,
                number: printing.number,
                price: best.price,
              }
            : null,
        }
      }),
    }
  }

  return { getCard, getDeck, getNeeds }
}
