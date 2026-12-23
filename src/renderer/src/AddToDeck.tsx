import { useContext } from 'react'
import { MAX_COPIES } from '../../shared/decks'
import type { CardListItem } from '../../shared/browse'
import { DeckContext } from './deckContext'

interface Props {
  card: Pick<CardListItem, 'id' | 'name' | 'setName' | 'number'>
  /** Without it, the button only shows a plus sign. */
  label?: string
  /** The printings whose copies are counted. Without it, only this one. */
  printings?: readonly string[]
}

/** Adds a copy to the open deck and shows how many it has. Nothing without an open deck. */
export function AddToDeck({ card, label, printings = [card.id] }: Props) {
  const deck = useContext(DeckContext)
  if (!deck) return null
  const count = printings.reduce((sum, id) => sum + (deck.counts.get(id) ?? 0), 0)
  return (
    <div className="row add-to-deck">
      {count > 0 && (
        <span
          className="copies"
          title={
            printings.length > 1 ? 'Copies in the deck, of any printing' : 'Copies in the deck'
          }
        >
          {count}
        </span>
      )}
      <button
        type="button"
        aria-label={`Add ${card.name}, ${card.setName} ${card.number} to the deck`}
        title="Add to the deck"
        disabled={(deck.counts.get(card.id) ?? 0) >= MAX_COPIES}
        onClick={() => deck.change(card.id, 1)}
      >
        {label ?? '+'}
      </button>
    </div>
  )
}
