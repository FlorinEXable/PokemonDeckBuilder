import { useEffect, useState } from 'react'
import type { Deck } from '../../shared/decks'
import type { DeckExport } from '../../shared/deckText'
import { CopyText } from './CopyText'

/** The open deck as text for Pokémon TCG Live, beside its cards or in place of them. */
export function ExportDeck({ deck }: { deck: Deck }) {
  const [result, setResult] = useState<DeckExport>()
  const [error, setError] = useState<string>()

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

  return (
    <section className="export-deck" aria-label="Export">
      <p>Copy this text, then import it in Pokémon TCG Live.</p>
      {error && <p role="alert">{error}</p>}
      {result && (
        <CopyText label="Deck text" text={result.text}>
          {result.warnings.map((warning) => (
            <p key={warning} className="not-yet-legal">
              {warning}
            </p>
          ))}
        </CopyText>
      )}
    </section>
  )
}
