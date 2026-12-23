import { useCallback, useEffect, useState } from 'react'
import { DECK_SIZE } from '../../core/deck'
import type { Deck, DeckSummary } from '../../shared/decks'
import { ImportDeck } from './ImportDeck'
import { countLabel, formatDate } from './labels'
import { NameForm } from './NameForm'

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** The deck beside the cards. The list is read again when it changes. */
  openDeck: Deck | null
  /** Changes when the stored cards or their legality do. */
  dataVersion: string
  onOpen: (id: number) => void
  /** A deck was renamed or deleted. */
  onChange: () => void
}

/** Every saved deck, with what can be done to a whole deck. */
export function DeckList({ active, openDeck, dataVersion, onOpen, onChange }: Props) {
  const [decks, setDecks] = useState<DeckSummary[]>()
  const [error, setError] = useState<string>()
  /** The deck whose name is being changed or whose deletion must be confirmed. */
  const [asking, setAsking] = useState<{ id: number; about: 'name' | 'delete' }>()

  const [importing, setImporting] = useState(false)

  const load = useCallback(
    () => window.api.listDecks().then(setDecks, (reason: unknown) => setError(String(reason))),
    [],
  )
  // Checking every deck is too slow to repeat for each change of the deck beside the cards.
  useEffect(() => {
    if (active) void load()
  }, [active, load, openDeck, dataVersion])

  /** Returns whether it succeeded. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError(undefined)
      setAsking(undefined)
      await load()
      onChange()
      return true
    } catch (reason) {
      setError(String(reason))
      return false
    }
  }

  return (
    <>
      <NameForm
        label="New deck name"
        button="Create deck"
        onSave={(name) =>
          run(async () => {
            onOpen(await window.api.createDeck(name))
          })
        }
      />
      {importing ? (
        <ImportDeck
          title="Import a deck"
          save={{ label: 'Name of the imported deck', button: 'Save deck' }}
          onSave={async (name, cards) => {
            const id = await window.api.importDeck(name, cards)
            setImporting(false)
            onOpen(id)
          }}
          onCancel={() => setImporting(false)}
        />
      ) : (
        <p>
          <button type="button" onClick={() => setImporting(true)}>
            Import from Pokémon TCG Live
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {decks?.length === 0 && <p>You have no decks yet. Name your first one above.</p>}
      <ul className="decks" aria-label="Decks">
        {decks?.map((deck) => {
          const { id, name, cards, updatedAt, notLegal, rotation } = deck
          const about = asking?.id === id ? asking.about : undefined
          return (
            <li key={id} aria-label={name}>
              {about === 'name' ? (
                <NameForm
                  label="Deck name"
                  button="Save name"
                  start={name}
                  onSave={(next) => run(() => window.api.renameDeck(id, next))}
                  onCancel={() => setAsking(undefined)}
                />
              ) : (
                <>
                  <div className="deck-name">
                    <strong>{name}</strong>
                    <span>
                      {cards} of {DECK_SIZE} cards · changed {new Date(updatedAt).toLocaleString()}
                    </span>
                    {notLegal.length > 0 && (
                      <span className="not-legal">Not legal now: {notLegal.join(', ')}</span>
                    )}
                    {rotation.map(({ from, cards }) => (
                      <span key={from} className="not-yet-legal">
                        Not legal from {formatDate(from)}: {cards.join(', ')}
                      </span>
                    ))}
                  </div>
                  {about === 'delete' ? (
                    // The key makes these new buttons. Otherwise, "Keep" would not get the focus.
                    <div key="question" className="row">
                      <span>{describeDeletion(deck)}</span>
                      <button
                        type="button"
                        onClick={() => void run(() => window.api.deleteDeck(id))}
                      >
                        Yes, delete
                      </button>
                      <button type="button" autoFocus onClick={() => setAsking(undefined)}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="row">
                      <button type="button" onClick={() => onOpen(id)}>
                        Open
                      </button>
                      <button type="button" onClick={() => void run(() => window.api.copyDeck(id))}>
                        Copy
                      </button>
                      <button type="button" onClick={() => setAsking({ id, about: 'name' })}>
                        Rename
                      </button>
                      <button type="button" onClick={() => setAsking({ id, about: 'delete' })}>
                        Delete
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function describeDeletion({ games, plans }: DeckSummary): string {
  const lost = [
    ...(games ? [countLabel(games, 'recorded game')] : []),
    ...(plans ? [`its plans and notes for ${countLabel(plans, 'matchup')}`] : []),
  ]
  if (lost.length === 0) return 'Delete this deck for good?'
  return `Delete this deck for good, with ${lost.join(' and ')}?`
}
