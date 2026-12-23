import { useContext, useEffect, useState } from 'react'
import type { Price, VariantPrice } from '../../shared/prices'
import { formatDate, variantLabel } from './labels'
import { PriceContext } from './priceContext'
import { formatCents, formatDates, joinDates, versionLabel } from './priceLabels'

/** The price of each variant of a card, and of its special foils. */
export function CardPrices({ id }: { id: string }) {
  const version = useContext(PriceContext)
  const [prices, setPrices] = useState<VariantPrice[] | null>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    window.api.getCardPrices(id).then(
      (next) => {
        if (!current) return
        setPrices(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [id, version])

  const all = prices?.flatMap(({ price, special }) => [price, ...special.map((one) => one.price)])
  const dates = joinDates(
    ...(all ?? []).map((price) => price && { from: price.date, to: price.date }),
  )
  /** Its own date only when the dates differ. */
  const show = (price: Price | null) => {
    if (!price) return 'Unknown'
    const day = dates && dates.from !== dates.to ? ` (${formatDate(price.date)})` : ''
    return formatCents(price.cents) + day
  }
  return (
    <section aria-label="Prices">
      <h3>Prices</h3>
      {error && <p role="alert">{error}</p>}
      {prices === null && (
        <p>The prices of this card are not downloaded yet. Get them on the Card data screen.</p>
      )}
      {prices && (
        <>
          <ul className="card-prices">
            {prices.map(({ variant, price, hasPlain, special }) => (
              <li key={variant} data-testid={`price-${variant}`}>
                <span>{variantLabel(variant)}</span> <strong>{show(price)}</strong>
                {special.length > 0 && (
                  <>
                    {!hasPlain && price && special.length > 1 && (
                      <span className="hint"> for the cheapest of these</span>
                    )}
                    <ul>
                      {special.map((one) => (
                        <li key={`${one.foil} ${one.stamp}`}>
                          <span>{versionLabel(one)}</span> <strong>{show(one.price)}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="hint">{formatDates(dates)}.</p>
        </>
      )}
    </section>
  )
}
