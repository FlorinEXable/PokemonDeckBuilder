import { PRICE_HOURS, type PriceDownloadResult, type PriceProgress } from '../../shared/prices'
import type { Databases } from '../db/databases'
import { getCardsToPrice, getPriceCounts, savePrices, type CardPrices } from '../db/prices'
import { createJob, type Job } from '../job'
import { mapLimited, PermanentError, type HttpOptions } from './http'
import { getCardPrices } from './tcgdex'

const PARALLEL = 6
/** Cards saved in one step. */
const BATCH = 50
/** Connection and server failures in a row after which the source counts as out of reach. */
const MAX_FAILURES = 10

/**
 * Downloads the prices of every card, one request each. Saves them in small steps, so that a download
 * that stops keeps what it has, and the next one continues with the rest. The job never rejects.
 */
export function createPriceDownloader(
  db: Databases['cards'],
  onProgress: (progress: PriceProgress) => void = () => {},
  options: HttpOptions = {},
  now: () => Date = () => new Date(),
): Job<PriceDownloadResult> {
  return createJob(async (signal) => {
    let waiting: CardPrices[] = []
    let ended = false
    const save = () => {
      if (!waiting.length) return
      const batch = waiting
      waiting = []
      savePrices(db, batch, now().toISOString())
    }
    const onAbort = () => {
      ended = true
      // At once, because the database closes right after this when the app does.
      try {
        save()
      } catch (error) {
        console.error('The last prices could not be saved.', error)
      }
    }
    signal.addEventListener('abort', onAbort, { once: true })

    try {
      const start = now()
      const after = new Date(start.getTime() - PRICE_HOURS * 3_600_000)
      const ids = getCardsToPrice(db, after.toISOString(), start.toISOString())
      const total = getPriceCounts(db).cards
      let done = total - ids.length
      let failed = 0
      let failuresInRow = 0
      onProgress({ done, total })

      const download = async (cardId: string) => {
        try {
          const versions = await getCardPrices(cardId, { ...options, signal })
          failuresInRow = 0
          return { cardId, versions }
        } catch (error) {
          signal.throwIfAborted()
          failed++
          // Only this card is wrong. Stopping would block the cards after it at every download.
          if (error instanceof PermanentError) failuresInRow = 0
          else if (++failuresInRow >= MAX_FAILURES) throw error
          return null
        }
      }
      await mapLimited(ids, PARALLEL, async (cardId) => {
        const prices = await download(cardId)
        // Answers can still arrive after the download has ended.
        if (ended) return
        if (prices) waiting.push(prices)
        if (waiting.length >= BATCH) save()
        onProgress({ done: ++done, total })
      })
      signal.throwIfAborted()
      save()
      return { status: 'done', checked: ids.length - failed, failed }
    } catch (error) {
      if (signal.aborted) return { status: 'cancelled' }
      ended = true
      let problem = error
      try {
        save()
      } catch (saveError) {
        problem = saveError
      }
      const message = problem instanceof Error ? problem.message : String(problem)
      return { status: 'failed', message }
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
  })
}
