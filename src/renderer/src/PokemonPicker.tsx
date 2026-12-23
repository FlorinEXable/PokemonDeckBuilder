import { Fragment, useEffect, useId, useState } from 'react'
import { EMPTY_QUERY, type CardListItem } from '../../shared/browse'
import type { DeckCard } from '../../shared/decks'
import { LEGALITY_LABELS } from './labels'

/** More than this is not worth scrolling through. */
const MAX_SHOWN = 50

/** The Pokémon of a deck. */
export interface PokemonGroup {
  /** The name of the deck, or "your deck". */
  deck: string
  cards: readonly DeckCard[]
}

interface Props {
  label: string
  /** Listed first, and before anything is typed. */
  groups: readonly PokemonGroup[]
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Whether to move the keyboard focus here at once. */
  focus: boolean
  onChoose: (id: string) => void
}

/** Finds one Pokémon card by name. */
export function PokemonPicker({ label, groups, dataVersion, focus, onChoose }: Props) {
  const [text, setText] = useState('')
  const [found, setFound] = useState<{ text: string; cards: CardListItem[] }>()
  const [error, setError] = useState<string>()
  const field = useId()
  const wanted = text.trim()

  useEffect(() => {
    if (!wanted) return
    // An answer that arrives after the next search started is out of date.
    let current = true
    window.api.searchCards({ ...EMPTY_QUERY, text: wanted, kinds: ['Pokemon'] }).then(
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
  }, [wanted, dataVersion])

  /** The decks that have a card. */
  const decksWith = (id: string) =>
    groups.filter(({ cards }) => cards.some((card) => card.id === id)).map(({ deck }) => deck)
  const inDecks = new Set(groups.flatMap(({ cards }) => cards.map(({ id }) => id)))
  const results = found?.cards ?? []
  const lists: { heading: string | null; cards: readonly CardListItem[] }[] = wanted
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
        placeholder="Name of a Pokémon"
        value={text}
        maxLength={200}
        autoFocus={focus}
        onChange={(event) => setText(event.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {found?.text === wanted && results.length === 0 && <p>No Pokémon found.</p>}
      {lists.map(
        ({ heading, cards }, index) =>
          cards.length > 0 && (
            <Fragment key={index}>
              {heading && <h3>{heading}</h3>}
              <ul className="found-pokemon" aria-label={heading ?? 'Found Pokémon'}>
                {cards.slice(0, MAX_SHOWN).map((card) => (
                  <li key={card.id}>
                    <button type="button" onClick={() => onChoose(card.id)}>
                      <strong>{card.name}</strong>
                      <span>
                        {card.setName} {card.number}
                        {!heading && decksWith(card.id).map((deck) => ` · in ${deck}`)} ·{' '}
                        <span className={card.legality.status} title={card.legality.reason}>
                          {LEGALITY_LABELS[card.legality.status]}
                        </span>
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
