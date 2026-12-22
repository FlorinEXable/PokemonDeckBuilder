import { compareCards } from '../../core/cards/compare'
import {
  MAX_LISTED_CHANGES,
  type UpdateProgress,
  type UpdateResult,
  type UpdateSummary,
} from '../../shared/api'
import { getCardVersions, getSetDates } from '../db/cardQueries'
import { contentHash, saveCards } from '../db/cards'
import type { Databases } from '../db/databases'
import { downloadCards, type DownloadOptions } from './download'

export interface CardUpdater {
  /** Never rejects. A second call joins the update that is already running. */
  run(): Promise<UpdateResult>
  cancel(): void
  isRunning(): boolean
}

export function createCardUpdater(
  db: Databases['cards'],
  onProgress: (progress: UpdateProgress) => void = () => {},
  download: (options: DownloadOptions) => ReturnType<typeof downloadCards> = downloadCards,
): CardUpdater {
  let running: { result: Promise<UpdateResult>; abort: AbortController } | undefined

  async function update(signal: AbortSignal): Promise<UpdateResult> {
    try {
      const data = await download({ signal, onProgress })
      signal.throwIfAborted()
      const summary = summarize(db, data)
      // Nothing is written before this point, and this either replaces everything or nothing.
      saveCards(db, data, summary)
      return { status: 'done', summary }
    } catch (error) {
      if (signal.aborted) return { status: 'cancelled' }
      return { status: 'failed', message: error instanceof Error ? error.message : String(error) }
    }
  }

  return {
    run() {
      if (!running) {
        const abort = new AbortController()
        const result = update(abort.signal).finally(() => (running = undefined))
        running = { result, abort }
      }
      return running.result
    },
    cancel: () => running?.abort.abort(),
    isRunning: () => running !== undefined,
  }
}

function summarize(
  db: Databases['cards'],
  data: Awaited<ReturnType<typeof downloadCards>>,
): UpdateSummary {
  const before = getCardVersions(db)
  const after = data.cards.map((card) => ({
    id: card.id,
    name: card.name,
    hash: contentHash(card),
  }))
  const changes = compareCards(before, after)
  const count = (kind: string) => changes.filter((change) => change.kind === kind).length
  const first = before.length === 0
  const oldSets = new Map(getSetDates(db).map((set) => [set.id, set]))
  const redated = data.sets.filter((set) => {
    const old = oldSets.get(set.id)
    return old && (old.releaseDate !== set.releaseDate || old.legalFrom !== set.legalFrom)
  })
  return {
    finishedAt: new Date().toISOString(),
    first,
    newSets: first ? [] : data.sets.filter((set) => !oldSets.has(set.id)).map((set) => set.name),
    redatedSets: redated.map((set) => set.name),
    added: count('added'),
    changed: count('changed'),
    removed: count('removed'),
    changes: first ? [] : changes.slice(0, MAX_LISTED_CHANGES),
    issues: data.issues,
  }
}
