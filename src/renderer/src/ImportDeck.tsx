import { useState, type FormEvent } from 'react'
import { DECK_SIZE } from '../../core/deck'
import { MAX_DECK_TEXT, type ImportLine, type ImportPreview } from '../../shared/deckText'
import { LEGALITY_LABELS } from './labels'
import { NameForm } from './NameForm'

interface Props {
  /** Opens the new deck. */
  onSaved: (id: number) => void
  onCancel: () => void
}

/** Turns text from Pokémon TCG Live into a new deck, after showing what was found. */
export function ImportDeck({ onSaved, onCancel }: Props) {
  const [text, setText] = useState('')
  const [checked, setChecked] = useState<{ text: string; preview: ImportPreview }>()
  /** The card for each line that needs a choice, by line number. Empty to leave the line out. */
  const [choices, setChoices] = useState<ReadonlyMap<number, string>>(new Map())
  const [error, setError] = useState<string>()

  // Changing the text makes the preview wrong, so it disappears.
  const preview = checked?.text === text ? checked.preview : undefined
  const unsure = preview?.lines.filter(({ status }) => status !== 'matched') ?? []
  const matched = preview?.lines.filter(({ status }) => status === 'matched') ?? []
  const cardFor = (line: ImportLine) => choices.get(line.line) ?? line.cardId ?? ''
  const wanted = preview?.lines.filter((line) => cardFor(line)) ?? []
  const leftOut = (preview?.lines.length ?? 0) - wanted.length
  const total = wanted.reduce((sum, { count }) => sum + count, 0)

  async function check(event: FormEvent) {
    event.preventDefault()
    if (text.length > MAX_DECK_TEXT) {
      setError('This text is too long to be a deck.')
      return
    }
    try {
      const result = await window.api.previewImport(text)
      setChoices(new Map())
      setChecked({ text, preview: result })
      setError(undefined)
    } catch (reason) {
      setError(String(reason))
    }
  }

  async function save(name: string): Promise<boolean> {
    try {
      const cards = wanted.map((line) => ({ id: cardFor(line), count: line.count }))
      onSaved(await window.api.importDeck(name, cards))
      return true
    } catch (reason) {
      setError(String(reason))
      return false
    }
  }

  return (
    <section className="import-deck" aria-label="Import a deck">
      <form onSubmit={(event) => void check(event)}>
        <label htmlFor="deck-text">
          In Pokémon TCG Live, export the deck to copy it. Then paste it here.
        </label>
        <textarea
          id="deck-text"
          rows={10}
          spellCheck={false}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="row">
          <button type="submit" disabled={!text.trim()}>
            Preview
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <section aria-label="Import preview">
          <h2>Preview</h2>
          <p role="status">
            {total} of {DECK_SIZE} cards will be saved.
            {leftOut > 0 && (
              <strong className="not-legal">
                {' '}
                {leftOut === 1 ? '1 line is' : `${leftOut} lines are`} left out.
              </strong>
            )}
          </p>
          {preview.notices.map((notice) => (
            <p key={notice} className="not-yet-legal">
              {notice}
            </p>
          ))}
          {preview.lines.length === 0 && <p>The text has no cards.</p>}
          {unsure.length > 0 && (
            <>
              <h3>Check these lines</h3>
              <ul className="import-lines" aria-label="Lines to check">
                {unsure.map((line) => (
                  <li key={line.line} aria-label={line.text}>
                    <strong>{line.text}</strong>
                    <span className={cardFor(line) ? 'not-yet-legal' : 'not-legal'}>
                      {line.message}
                      {!cardFor(line) && ' Left out.'}
                    </span>
                    {line.choices.length > 0 && (
                      <select
                        aria-label={`Card for ${line.text}`}
                        value={cardFor(line)}
                        onChange={(event) =>
                          setChoices(new Map(choices).set(line.line, event.target.value))
                        }
                      >
                        <option value="">Leave out</option>
                        {line.choices.map((card) => (
                          <option key={card.id} value={card.id}>
                            {describe(card)}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {matched.length > 0 && (
            <details>
              <summary>
                {matched.length === 1 ? '1 line matches' : `${matched.length} lines match`} by set
                code, number and name
              </summary>
              <ul>
                {matched.map(({ line, count, choices }) => (
                  <li key={line}>
                    {count} × {describe(choices[0]!)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {total > 0 && (
            <NameForm label="Name of the imported deck" button="Save deck" onSave={save} />
          )}
        </section>
      )}
    </section>
  )
}

function describe({ name, setName, number, legality }: ImportLine['choices'][number]): string {
  const label = legality.status === 'legal' ? '' : ` (${LEGALITY_LABELS[legality.status]})`
  return `${name}, ${setName} ${number}${label}`
}
