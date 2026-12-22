import { createLegalityChecker } from '../../core/legality'
import type { CardListItem, CardQuery } from '../../shared/browse'
import type { Format, Legality } from '../../shared/legality'
import { queryCards } from '../db/browseQueries'
import { getDataVersion, getLegalityData } from '../db/cardQueries'
import type { Databases } from '../db/databases'

/** Searches the stored cards and adds the legality of each one on the current date. */
export function createCardBrowser(
  db: Databases['cards'],
  format: Format,
  today: () => string,
): (query: CardQuery) => CardListItem[] {
  let cached: { key: string; legality: Map<string, Legality> } | undefined

  /** Checking every card is too slow to repeat for each search. */
  function getLegality(): Map<string, Legality> {
    const date = today()
    const key = `${date} ${getDataVersion(db)}`
    if (cached?.key !== key) {
      const { cards, sets } = getLegalityData(db)
      const check = createLegalityChecker(format, date, cards, sets)
      // Equal results share one object, which makes sending thousands of cards much faster.
      const shared = new Map<string, Legality>()
      const share = (result: Legality) => {
        const text = `${result.status} ${result.reason}`
        if (!shared.has(text)) shared.set(text, result)
        return shared.get(text)!
      }
      cached = { key, legality: new Map(cards.map((card) => [card.id, share(check(card))])) }
    }
    return cached.legality
  }

  return ({ legality: wanted, ...query }) => {
    const legality = getLegality()
    const found = queryCards(db, query).map((card) => ({
      ...card,
      legality: legality.get(card.id)!,
    }))
    return wanted.length ? found.filter((card) => wanted.includes(card.legality.status)) : found
  }
}
