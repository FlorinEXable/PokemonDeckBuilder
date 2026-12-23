import { useCallback, useEffect, useState } from 'react'
import type { DeckVersion } from '../../shared/decks'
import { NameForm } from './NameForm'

interface Props {
  deckId: number
  onRestore: (versionId: number) => void
}

/** Saved versions of the open deck, beside its cards or in place of them. */
export function DeckVersions({ deckId, onRestore }: Props) {
  const [versions, setVersions] = useState<DeckVersion[]>()
  const [error, setError] = useState<string>()
  /** The version whose deletion must be confirmed. */
  const [deleting, setDeleting] = useState<number>()

  const load = useCallback(
    () =>
      window.api
        .listDeckVersions(deckId)
        .then(setVersions, (reason: unknown) => setError(String(reason))),
    [deckId],
  )
  useEffect(() => void load(), [load])

  /** Returns whether it succeeded. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    try {
      await action()
      setError(undefined)
      setDeleting(undefined)
      await load()
      return true
    } catch (reason) {
      setError(String(reason))
      return false
    }
  }

  return (
    <section aria-label="Versions">
      <p>Save the cards as they are now, to return to them later.</p>
      <NameForm
        label="Version name"
        button="Save version"
        onSave={(name) => run(() => window.api.saveDeckVersion(deckId, name))}
      />
      {error && <p role="alert">{error}</p>}
      <ul className="deck-versions">
        {versions?.map(({ id, name, cards, createdAt }) => (
          <li key={id} aria-label={name}>
            <div className="deck-name">
              <strong>{name}</strong>
              <span>
                {cards} {cards === 1 ? 'card' : 'cards'} · {new Date(createdAt).toLocaleString()}
              </span>
            </div>
            {deleting === id ? (
              <div className="row">
                <span>Delete for good?</span>
                <button
                  type="button"
                  onClick={() => void run(() => window.api.deleteDeckVersion(id))}
                >
                  Yes, delete
                </button>
                <button type="button" autoFocus onClick={() => setDeleting(undefined)}>
                  Keep
                </button>
              </div>
            ) : (
              <div className="row">
                <button
                  type="button"
                  title="Replaces the cards in the deck. Undo brings them back."
                  onClick={() => onRestore(id)}
                >
                  Restore
                </button>
                <button type="button" onClick={() => setDeleting(id)}>
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
