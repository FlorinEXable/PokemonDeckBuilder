import type { Price, PriceTotal, PriceVersion, VariantPrice } from '../shared/prices'
import { sortVariants } from './collection'

const isPlain = ({ foil, stamp }: PriceVersion) => !foil && !stamp

/**
 * The prices of each variant of one printing. `variants` are those of the card data, which are listed
 * also without a price. A plain version without a price makes the variant unknown: a special foil can
 * cost many times more, so it never stands in for it.
 */
export function groupPrices(
  versions: readonly PriceVersion[],
  variants: readonly string[] = [],
): VariantPrice[] {
  const all = sortVariants([...new Set([...variants, ...versions.map(({ variant }) => variant)])])
  return all.map((variant) => {
    const mine = versions.filter((version) => version.variant === variant)
    const plain = mine.filter(isPlain)
    const special = mine.filter((version) => !isPlain(version))
    return {
      variant,
      price: cheapestOf((plain.length ? plain : special).map(({ price }) => price)),
      hasPlain: plain.length > 0,
      special,
    }
  })
}

/** What a printing costs in its cheapest variant. Decks do not say which variant a copy is. */
export const printingPrice = (versions: readonly PriceVersion[]): Price | null =>
  cheapestOf(groupPrices(versions).map(({ price }) => price))

/** Null when none is known. The first of equal prices wins. */
export function cheapestOf(prices: readonly (Price | null)[]): Price | null {
  return prices.reduce(
    (best, price) => (price && (!best || price.cents < best.cents) ? price : best),
    null,
  )
}

/** Adds up copies. Those without a price are counted, never taken for free. */
export function addPrices(
  items: readonly { name: string; count: number; price: Price | null }[],
): PriceTotal {
  const total: PriceTotal = { cents: 0, priced: 0, unknown: 0, unknownNames: [], dates: null }
  for (const { name, count, price } of items) {
    if (count === 0) continue
    if (!price) {
      total.unknown += count
      if (!total.unknownNames.includes(name)) total.unknownNames.push(name)
      continue
    }
    const { date } = price
    total.cents += price.cents * count
    total.priced += count
    total.dates = {
      from: total.dates && total.dates.from < date ? total.dates.from : date,
      to: total.dates && total.dates.to > date ? total.dates.to : date,
    }
  }
  return total
}
