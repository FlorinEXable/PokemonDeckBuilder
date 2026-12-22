import { checkCards } from '../../core/cards/check'
import { enrichCards, type Correction } from '../../core/cards/enrich'
import type { UpdateProgress } from '../../shared/api'
import type { Card, CardIssue, CardSet } from '../../shared/cards'
import { cardSources, corrections, type CardSources } from './config'
import { mapLimited, type HttpOptions } from './http'
import { getReferenceCards } from './tagSource'
import { getSet, getSetCards, listSets } from './tcgdex'

export interface DownloadOptions extends HttpOptions {
  onProgress?: (progress: UpdateProgress) => void
}

export interface CardDownload {
  sets: CardSet[]
  cards: Card[]
  issues: CardIssue[]
  /** How many cards had each field completed from another printing or source. */
  filled: Record<string, number>
}

const PARALLEL_SETS = 6

/** Downloads, completes and checks every card. Saves nothing, and fails as a whole. */
export async function downloadCards(
  options: DownloadOptions = {},
  sources: CardSources = cardSources,
  fixes: readonly Correction[] = corrections,
): Promise<CardDownload> {
  const listings = (
    await mapLimited(sources.series, PARALLEL_SETS, (series) => listSets(series, options))
  ).flat()

  let setsDone = 0
  const report = () => options.onProgress?.({ setsDone, setsTotal: listings.length })
  report()
  const downloads = await mapLimited(listings, PARALLEL_SETS, async (listing) => {
    const source = sources.sets[listing.id]
    const [set, cards, references] = await Promise.all([
      getSet(listing, options),
      getSetCards(listing.id, options),
      source?.tagSource ? getReferenceCards(listing.id, source.tagSource, options) : [],
    ])
    setsDone++
    report()
    return {
      set: { ...set, legalFrom: source?.legalFrom ?? null },
      cards,
      references,
      expected: {
        id: set.id,
        name: set.name,
        known: source !== undefined,
        cards: source?.cards ?? listing.cards,
      },
    }
  })

  const { cards, issues, filled } = enrichCards(
    downloads.flatMap((download) => download.cards),
    downloads.flatMap((download) => download.references),
    fixes,
  )
  const problems = checkCards(
    cards,
    downloads.map((download) => download.expected),
    sources.marks,
  )
  return {
    sets: downloads.map((download) => download.set),
    cards,
    issues: [...issues, ...problems],
    filled,
  }
}
