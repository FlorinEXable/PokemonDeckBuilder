import { useEffect, useState } from 'react'
import type { CardListItem } from '../../shared/browse'
import type { DeckCard } from '../../shared/decks'
import { CardPicture } from './CardPicture'
import { LEGALITY_LABELS } from './labels'

interface Props {
  /** Its count is 0 when the last copy was removed while this is shown beside the cards. */
  card: DeckCard
  onSwap: (newCardId: string) => void
  onCancel: () => void
}

/** The other printings of a card in the deck, beside the deck's cards or in place of them. */
export function SwapPrinting({ card, onSwap, onCancel }: Props) {
  const [printings, setPrintings] = useState<CardListItem[]>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    window.api.getCard(card.id).then(
      (details) =>
        current && setPrintings((details?.printings ?? []).filter(({ id }) => id !== card.id)),
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [card.id])

  return (
    <section aria-label="Swap printing">
      {card.count > 0 ? (
        <p>
          Choose a printing to replace {card.count === 1 ? 'the copy' : `all ${card.count} copies`}{' '}
          of <strong>{card.name}</strong> {card.setCode ?? card.setName} {card.number}.
        </p>
      ) : (
        <p>
          No copies of <strong>{card.name}</strong> {card.setCode ?? card.setName} {card.number} are
          left to replace.
        </p>
      )}
      <button type="button" autoFocus onClick={onCancel}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
      {printings?.length === 0 && <p>There are no other printings.</p>}
      <ul className="deck-images swap-choices">
        {printings?.map((other) => (
          <li key={other.id}>
            <button
              type="button"
              className="open-card"
              aria-label={`Use ${other.name}, ${other.setName} ${other.number}`}
              disabled={card.count === 0}
              onClick={() => onSwap(other.id)}
            >
              <CardPicture card={other} />
              <span title={`${other.setName} ${other.number}`}>
                {other.setCode ?? other.setName} {other.number}
              </span>
              {other.legality.status !== 'legal' && (
                <span className={other.legality.status} title={other.legality.reason}>
                  {LEGALITY_LABELS[other.legality.status]}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
