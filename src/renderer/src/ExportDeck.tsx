import { useEffect, useRef, useState } from 'react'
import type { Deck } from '../../shared/decks'
import type { DeckExport } from '../../shared/deckText'

/** The open deck as text for Pokémon TCG Live, in place of its cards. */
export function ExportDeck({ deck }: { deck: Deck }) {
  const [result, setResult] = useState<DeckExport>()
  const [error, setError] = useState<string>()
  /** The text that is on the clipboard. */
  const [copied, setCopied] = useState<string>()
  const field = useRef<HTMLTextAreaElement>(null)

  // Cards can still be added while the text is shown.
  useEffect(() => {
    let current = true
    window.api.exportDeck(deck.id).then(
      (next) => {
        if (!current) return
        setResult(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [deck])

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setError(undefined)
    } catch {
      field.current?.select()
      setError('The text could not be copied. It is selected, so press Ctrl+C.')
    }
  }

  return (
    <section className="export-deck" aria-label="Export">
      <p>Copy this text, then import it in Pokémon TCG Live.</p>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          <button type="button" onClick={() => void copy(result.text)}>
            Copy text
          </button>{' '}
          <span role="status">{copied === result.text && 'Copied.'}</span>
          {result.warnings.map((warning) => (
            <p key={warning} className="not-yet-legal">
              {warning}
            </p>
          ))}
          <textarea ref={field} aria-label="Deck text" readOnly rows={20} value={result.text} />
        </>
      )}
    </section>
  )
}
