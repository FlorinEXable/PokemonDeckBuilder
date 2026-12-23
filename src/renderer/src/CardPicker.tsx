import { Fragment, useEffect, useId, useState, type DragEvent } from 'react'
import { EMPTY_QUERY, type CardFilters, type CardListItem } from '../../shared/browse'
import type { Legality } from '../../shared/legality'
import { LEGALITY_LABELS } from './labels'

/** More than this is not worth scrolling through. */
const MAX_SHOWN = 50

export interface PickerCard extends Pick<
  CardListItem,
  'id' | 'name' | 'kind' | 'setName' | 'number'
> {
  /** Not shown when it is left out. */
  legality?: Legality
}

/** Cards of a deck. */
export interface CardGroup {
  /** The name of the deck, or "your deck". */
  deck: string
  cards: readonly PickerCard[]
}

interface Props {
  label: string
  /** What to look for, such as "Pokémon". */
  thing: string
  /** The cards that the search can find. */
  filters: Partial<CardFilters>
  /** Listed first, and before anything is typed. */
  groups: readonly CardGroup[]
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Whether to move the keyboard focus here at once. */
  focus: boolean
  onChoose: (card: PickerCard) => void
  /** Lets the cards be dragged. */
  onDrag?: (event: DragEvent, card: PickerCard) => void
}

/** Finds one card by name. */
export function CardPicker(props: Props) {
  const { label, thing, filters, groups, dataVersion, focus, onChoose, onDrag } = props
  const [text, setText] = useState('')
  const [found, setFound] = useState<{ text: string; cards: CardListItem[] }>()
  const [error, setError] = useState<string>()
  const field = useId()
  const wanted = text.trim()
  // The same filters can be another object each time.
  const filterText = JSON.stringify(filters)

  useEffect(() => {
    if (!wanted) return
    // An answer that arrives after the next search started is out of date.
    let current = true
    const query = { ...EMPTY_QUERY, ...(JSON.parse(filterText) as Partial<CardFilters>) }
    window.api.searchCards({ ...query, text: wanted }).then(
      (cards) => {
        if (!current) return
        setFound({ text: wanted, cards })
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [wanted, filterText, dataVersion])

  /** The decks that have a card. */
  const decksWith = (id: string) =>
    groups.filter(({ cards }) => cards.some((card) => card.id === id)).map(({ deck }) => deck)
  const inDecks = new Set(groups.flatMap(({ cards }) => cards.map(({ id }) => id)))
  const results = found?.cards ?? []
  const lists: { heading: string | null; cards: readonly PickerCard[] }[] = wanted
    ? [
        {
          heading: null,
          cards: [
            ...results.filter(({ id }) => inDecks.has(id)),
            ...results.filter(({ id }) => !inDecks.has(id)),
          ],
        },
      ]
    : groups.map(({ deck, cards }) => ({
        heading: groups.length > 1 ? `In ${deck}` : null,
        cards,
      }))

  return (
    <>
      <label htmlFor={field}>{label}</label>
      <input
        id={field}
        type="search"
        placeholder={`Name of ${/^[AEIOU]/.test(thing) ? 'an' : 'a'} ${thing}`}
        value={text}
        maxLength={200}
        autoFocus={focus}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {found?.text === wanted && results.length === 0 && <p>No {thing} found.</p>}
      {lists.map(
        ({ heading, cards }, index) =>
          cards.length > 0 && (
            <Fragment key={index}>
              {heading && <h3>{heading}</h3>}
              <ul className="found-cards" aria-label={heading ?? `Found ${thing}`}>
                {cards.slice(0, MAX_SHOWN).map((card) => (
                  <li
                    key={card.id}
                    draggable={!!onDrag}
                    onDragStart={(event) => onDrag?.(event, card)}
                  >
                    <button type="button" onClick={() => onChoose(card)}>
                      <strong>{card.name}</strong>
                      <span>
                        {card.setName} {card.number}
                        {!heading && decksWith(card.id).map((deck) => ` · in ${deck}`)}
                        {card.legality && (
                          <>
                            {' · '}
                            <span className={card.legality.status} title={card.legality.reason}>
                              {LEGALITY_LABELS[card.legality.status]}
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {cards.length > MAX_SHOWN && (
                <p className="hint">
                  The first {MAX_SHOWN} of {cards.length.toLocaleString('en')}. Type more to find
                  others.
                </p>
              )}
            </Fragment>
          ),
      )}
    </>
  )
}
