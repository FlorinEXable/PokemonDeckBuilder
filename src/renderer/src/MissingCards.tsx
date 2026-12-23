import { useContext, useEffect, useState } from 'react'
import type { CardNeed, DeckNeeds } from '../../shared/collection'
import type { Deck } from '../../shared/decks'
import { CollectionContext } from './collectionContext'
import { CopyText } from './CopyText'
import { countLabel } from './labels'

/** What the user lacks for the open deck, in place of its cards. */
export function MissingCards({ deck }: { deck: Deck }) {
  const owned = useContext(CollectionContext)?.owned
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
  }, [deck, owned])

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
          <p className="hint">
            Copies of every printing and variant of a card count, for each of your decks. Banned
            printings, and those from sets that are not legal, count only as themselves.
            {needs.basicEnergy > 0 &&
              ` Basic Energy (${needs.basicEnergy}) always counts as owned.`}
          </p>
          <Needs title="Missing" cards={lacking} />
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

function Needs({ title, cards }: { title: string; cards: CardNeed[] }) {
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

const describePrintings = ({ printings }: CardNeed) =>
  printings.map(({ setCode, setName, number }) => `${setCode ?? setName} ${number}`).join(', ')
