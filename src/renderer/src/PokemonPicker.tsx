import { useEffect, useId, useState } from 'react'
import { EMPTY_QUERY, type CardListItem } from '../../shared/browse'
import type { DeckCard } from '../../shared/decks'
import { LEGALITY_LABELS } from './labels'

/** More than this is not worth scrolling through. */
const MAX_SHOWN = 50

interface Props {
  label: string
  /** Listed first, and before anything is typed. */
  deckCards: readonly DeckCard[]
  /** Changes when the stored cards do. */
  dataVersion: string
  /** Whether to move the keyboard focus here at once. */
  focus: boolean
  onChoose: (id: string) => void
}

/** Finds one Pokémon card by name. */
export function PokemonPicker({ label, deckCards, dataVersion, focus, onChoose }: Props) {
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

  const inDeck = new Set(deckCards.map(({ id }) => id))
  const results = found?.cards ?? []
  const cards: readonly CardListItem[] = wanted
    ? [
        ...results.filter(({ id }) => inDeck.has(id)),
        ...results.filter(({ id }) => !inDeck.has(id)),
      ]
    : deckCards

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
      {found?.text === wanted && cards.length === 0 && <p>No Pokémon found.</p>}
      {cards.length > 0 && (
        <ul className="found-pokemon" aria-label="Found Pokémon">
          {cards.slice(0, MAX_SHOWN).map((card) => (
            <li key={card.id}>
              <button type="button" onClick={() => onChoose(card.id)}>
                <strong>{card.name}</strong>
                <span>
                  {card.setName} {card.number}
                  {inDeck.has(card.id) && ' · in your deck'} ·{' '}
                  <span className={card.legality.status} title={card.legality.reason}>
                    {LEGALITY_LABELS[card.legality.status]}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {cards.length > MAX_SHOWN && (
        <p className="hint">
          The first {MAX_SHOWN} of {cards.length.toLocaleString('en')}. Type more to find others.
        </p>
      )}
    </>
  )
}
