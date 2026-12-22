import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { DECK_SIZE } from '../../core/deck'
import { MAX_DECK_NAME, type Deck, type DeckSummary } from '../../shared/decks'

interface Props {
  /** The deck beside the cards. The list is read again when it changes. */
  openDeck: Deck | null
  onOpen: (id: number) => void
  /** A deck was renamed or deleted. */
  onChange: () => void
}

/** Every saved deck, with what can be done to a whole deck. */
export function DeckList({ openDeck, onOpen, onChange }: Props) {
  const [decks, setDecks] = useState<DeckSummary[]>()
  const [error, setError] = useState<string>()
  /** The deck whose name is being changed or whose deletion must be confirmed. */
  const [asking, setAsking] = useState<{ id: number; about: 'name' | 'delete' }>()

  const load = useCallback(
    () => window.api.listDecks().then(setDecks, (reason: unknown) => setError(String(reason))),
    [],
  )
  useEffect(() => void load(), [load, openDeck])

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
      {error && <p role="alert">{error}</p>}
      {decks?.length === 0 && <p>You have no decks yet. Name your first one above.</p>}
      <ul className="decks" aria-label="Decks">
        {decks?.map(({ id, name, cards, updatedAt }) => {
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
                  </div>
                  {about === 'delete' ? (
                    <div className="row">
                      <span>Delete this deck for good?</span>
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

interface NameFormProps {
  label: string
  button: string
  start?: string
  /** Returns whether the name was saved. If not, the typed name stays. */
  onSave: (name: string) => Promise<boolean>
  onCancel?: () => void
}

function NameForm({ label, button, start = '', onSave, onCancel }: NameFormProps) {
  const [name, setName] = useState(start)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    if (await onSave(name)) setName(start)
    setSaving(false)
  }

  return (
    <form className="row" onSubmit={(event) => void submit(event)}>
      <input
        type="text"
        aria-label={label}
        placeholder={label}
        value={name}
        maxLength={MAX_DECK_NAME}
        autoFocus={!!onCancel}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onCancel?.()}
      />
      <button type="submit" disabled={saving || !name.trim()}>
        {button}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  )
}
