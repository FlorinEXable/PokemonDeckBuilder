import { useContext, useEffect, useState } from 'react'
import type { Deck } from '../../shared/decks'
import type { DeckPrice } from '../../shared/prices'
import { PriceContext } from './priceContext'
import { describeUnknown, formatDates, formatTotal, joinDates, NO_PRICES } from './priceLabels'

/**
 * What the open deck costs. It always has three lines, because the cards below would otherwise move
 * under the pointer between two clicks.
 */
export function DeckPriceSummary({ deck }: { deck: Deck }) {
  const version = useContext(PriceContext)
  const [price, setPrice] = useState<DeckPrice | null>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    window.api.getDeckPrice(deck.id).then(
      (next) => {
        if (!current) return
        setPrice(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [deck, version])

  return (
    <section className="deck-price" aria-label="Deck price">
      {error ? (
        <p role="alert" title={error}>
          {error}
        </p>
      ) : price === null ? (
        <p>{NO_PRICES}</p>
      ) : (
        price &&
        deck.cards.length > 0 && (
          <>
            <PriceLines {...price} />
            <p>{formatDates(joinDates(price.listed.dates, price.cheapest.dates))}</p>
          </>
        )
      )}
    </section>
  )
}

/** Both totals, for a deck or for what is missing. */
export function PriceLines({ listed, cheapest, missing }: DeckPrice & { missing?: boolean }) {
  return (
    <>
      <p title={describeUnknown(listed)} data-testid="price-listed">
        {missing ? 'Missing, these printings' : 'These printings'}:{' '}
        <strong>{formatTotal(listed)}</strong>
      </p>
      <p title={describeUnknown(cheapest)} data-testid="price-cheapest">
        {missing ? 'Missing, cheapest printings' : 'Cheapest printings'}:{' '}
        <strong>{formatTotal(cheapest)}</strong>
      </p>
    </>
  )
}
