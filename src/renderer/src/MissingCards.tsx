import { useContext, useEffect, useState } from 'react'
import type { CardNeed, DeckNeeds } from '../../shared/collection'
import type { Deck } from '../../shared/decks'
import type { NeedPrice } from '../../shared/prices'
import { CollectionContext } from './collectionContext'
import { CopyText } from './CopyText'
import { PriceLines } from './DeckPriceSummary'
import { countLabel } from './labels'
import { PriceContext } from './priceContext'
import { describeUnknown, formatCents, formatDates, formatTotal, joinDates } from './priceLabels'

/** What the user lacks for the open deck, beside its cards or in place of them. */
export function MissingCards({ deck }: { deck: Deck }) {
  const owned = useContext(CollectionContext)?.owned
  const priceVersion = useContext(PriceContext)
  const [needs, setNeeds] = useState<DeckNeeds | null>()
  const [error, setError] = useState<string>()

  // The deck and the collection can both change while this is shown.
  useEffect(() => {
    let current = true
    window.api.getDeckNeeds(deck.id).then(
      (next) => {
        if (!current) return
        setNeeds(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [deck, owned, priceVersion])

  const price = needs?.price
  const prices = new Map(needs?.cards.map((card, index) => [card, price?.cards[index]]))
  const lacking = needs?.cards.filter((card) => card.missing > 0) ?? []
  const enough = needs?.cards.filter((card) => card.missing === 0) ?? []
  const leftOut = lacking.some((card) => card.notStored)
  return (
    <section className="missing-cards" aria-label="Missing cards">
      {error && <p role="alert">{error}</p>}
      {needs && (
        <>
          <p>
            <strong data-testid="missing-count">
              {deck.cards.length === 0
                ? 'This deck is empty.'
                : needs.missing === 0
                  ? 'You own every card of this deck.'
                  : `${countLabel(needs.missing, 'card')} missing.`}
            </strong>
          </p>
          {price && needs.missing > 0 && (
            <section aria-label="Price of the missing cards">
              <PriceLines {...price} missing />
              <p className="hint">
                {formatDates(joinDates(price.listed.dates, price.cheapest.dates))}.
              </p>
            </section>
          )}
          <p className="hint">
            Copies of every printing and variant of a card count, for each of your decks. Banned
            printings, and those from sets that are not legal, count only as themselves.
            {needs.basicEnergy > 0 &&
              ` Basic Energy (${needs.basicEnergy}) always counts as owned.`}
          </p>
          <Needs title="Missing" cards={lacking} prices={prices} />
          {needs.missing > 0 && (
            <CopyText label="Missing cards as text" text={needs.text} rows={8}>
              {needs.warnings.map((warning) => (
                <p key={warning} className="not-yet-legal">
                  {warning}
                </p>
              ))}
              {leftOut && (
                <p className="not-yet-legal">
                  Cards that are no longer in the card data are left out of the text.
                </p>
              )}
            </CopyText>
          )}
          <Needs title="Owned" cards={enough} />
        </>
      )}
    </section>
  )
}

interface NeedsProps {
  title: string
  cards: CardNeed[]
  /** Without an entry for cards that are not missing, or before the first download. */
  prices?: ReadonlyMap<CardNeed, NeedPrice | null | undefined>
}

function Needs({ title, cards, prices }: NeedsProps) {
  if (!cards.length) return null
  return (
    <table className="needs" aria-label={title}>
      <thead>
        <tr>
          <th scope="col">
            <strong>{title}</strong>
          </th>
          <th scope="col">Need</th>
          <th scope="col">Own</th>
          <th scope="col">Missing</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((card) => (
          <tr key={card.printings[0]!.id}>
            <th scope="row">
              <strong>{card.name}</strong>
              <span>{describePrintings(card)}</span>
              <PriceOf price={prices?.get(card)} />
              {card.notStored && (
                <span className="not-yet-legal">
                  No longer in the card data, so only copies of this printing count
                </span>
              )}
              {card.shared && (
                <span className="not-yet-legal">
                  Not enough for all your decks at once. Also in{' '}
                  {card.otherDecks.map(({ name, count }) => `${name} (${count})`).join(', ')}
                </span>
              )}
            </th>
            <td>{card.needed}</td>
            <td>{card.owned}</td>
            <td>{card.missing}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PriceOf({ price }: { price: NeedPrice | null | undefined }) {
  if (!price) return null
  const { listed, cheapest } = price
  return (
    <>
      <span title={describeUnknown(listed)}>These printings: {formatTotal(listed)}</span>
      <span>
        {cheapest
          ? `Cheapest: ${describePrinting(cheapest)}, ${formatCents(cheapest.price.cents)} each`
          : 'Cheapest: Unknown'}
      </span>
    </>
  )
}

const describePrinting = (printing: { setCode: string | null; setName: string; number: string }) =>
  `${printing.setCode ?? printing.setName} ${printing.number}`
const describePrintings = ({ printings }: CardNeed) => printings.map(describePrinting).join(', ')
