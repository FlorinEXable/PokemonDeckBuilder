import { useCallback, useEffect, useState } from 'react'
import type { CardStatus, UpdateProgress, UpdateSummary } from '../../shared/api'
import type { DeckUpdate } from '../../shared/decks'

/** Shows which cards are stored and downloads new ones. */
export function CardUpdate({ onStatus }: { onStatus: (status: CardStatus) => void }) {
  const [status, setStatus] = useState<CardStatus>()
  const [updating, setUpdating] = useState(false)
  const [progress, setProgress] = useState<UpdateProgress>()
  /** Your decks with cards that the last update changed, until the app closes. */
  const [decks, setDecks] = useState<DeckUpdate[]>([])
  const [notice, setNotice] = useState<string>()

  const show = useCallback(
    (next: CardStatus) => {
      setStatus(next)
      onStatus(next)
    },
    [onStatus],
  )

  const update = useCallback(async () => {
    setUpdating(true)
    setNotice(undefined)
    try {
      const result = await window.api.updateCards()
      const next = await window.api.getCardStatus()
      show(next)
      if (result.status === 'done') setDecks(result.decks)
      const kept = next.cards ? ' Your existing cards are unchanged.' : ''
      if (result.status === 'failed') setNotice(`The update failed. ${result.message}${kept}`)
      if (result.status === 'cancelled') setNotice(`The update was cancelled.${kept}`)
    } catch (error) {
      setNotice(String(error))
    } finally {
      setUpdating(false)
      setProgress(undefined)
    }
  }, [show])

  useEffect(() => window.api.onUpdateProgress(setProgress), [])

  useEffect(() => {
    window.api.getCardStatus().then(
      (next) => {
        show(next)
        // The window may have been reloaded during an update.
        if (next.updating) void update()
      },
      (error: unknown) => setNotice(String(error)),
    )
  }, [show, update])

  return (
    <section>
      <h2>Cards</h2>
      {status && (
        <p data-testid="card-count">
          {status.cards
            ? `${status.cards.toLocaleString('en')} cards from ${status.sets} sets are on this PC.`
            : 'There are no cards on this PC yet. The first download needs the internet.'}
        </p>
      )}
      <div className="row">
        <button type="button" onClick={() => void update()} disabled={!status || updating}>
          {status?.cards ? 'Update cards' : 'Download cards'}
        </button>
        {updating && (
          <>
            <button type="button" onClick={() => void window.api.cancelUpdate()}>
              Cancel
            </button>
            <progress
              aria-label="Update progress"
              value={progress?.setsDone ?? 0}
              max={progress?.setsTotal || 1}
            />
            {progress && progress.setsTotal > 0 && (
              <span>
                {progress.setsDone} of {progress.setsTotal} sets
              </span>
            )}
          </>
        )}
      </div>
      {notice && <p role="alert">{notice}</p>}
      {status?.lastUpdate && <Summary summary={status.lastUpdate} />}
      {decks.length > 0 && (
        <div data-testid="affected-decks">
          <p>This update changed cards in your decks:</p>
          <ul>
            {decks.map(({ id, name, changes }) => (
              <li key={id}>
                <strong>{name}</strong>: {changes.join('; ')}.
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function Summary({ summary }: { summary: UpdateSummary }) {
  const { first, newSets, redatedSets, added, changed, removed, changes, issues } = summary
  const total = added + changed + removed
  const counts = first
    ? `First download: ${added.toLocaleString('en')} cards.`
    : total
      ? `${added} new, ${changed} changed and ${removed} removed cards.`
      : newSets.length || redatedSets.length
        ? 'No cards changed.'
        : 'Nothing changed.'
  return (
    <div data-testid="last-update">
      <p>
        Last update: {new Date(summary.finishedAt).toLocaleString()}. {counts}
      </p>
      {newSets.length > 0 && <p>New sets: {newSets.join(', ')}.</p>}
      {redatedSets.length > 0 && (
        <p>
          Sets with a new release or legal date: {redatedSets.join(', ')}. Check their legality.
        </p>
      )}
      {changes.length > 0 && (
        <details>
          <summary>Changed cards</summary>
          <ul>
            {changes.map((change) => (
              <li key={change.id}>
                {change.name} ({change.id}): {change.kind}
              </li>
            ))}
            {total > changes.length && <li>and {total - changes.length} more</li>}
          </ul>
        </details>
      )}
      {issues.length > 0 && (
        <details>
          <summary>{issues.length} things to look at in the card data</summary>
          <ul>
            {issues.map((issue, index) => (
              <li key={index}>
                {issue.message} ({issue.subject})
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
