import { useContext } from 'react'
import type { CardListItem } from '../../shared/browse'
import { AddToDeck } from './AddToDeck'
import { CardPicture } from './CardPicture'
import { DeckContext, DRAG_TYPE } from './deckContext'
import { LEGALITY_LABELS } from './labels'

interface Props {
  card: CardListItem
  attempt?: number
  onOpen: (id: string) => void
}

/**
 * The contents of a list item: a picture that opens the card, and its main facts. With an open
 * deck, the card can be added to it.
 */
export function CardTile({ card, attempt, onOpen }: Props) {
  const { status, reason } = card.legality
  const deckOpen = useContext(DeckContext) !== null
  return (
    <>
      <button
        type="button"
        className="open-card"
        aria-label={`${card.name}, ${card.setName} ${card.number}`}
        draggable={deckOpen}
        onDragStart={(event) => {
          event.dataTransfer.setData(DRAG_TYPE, card.id)
          event.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={() => onOpen(card.id)}
      >
        <CardPicture card={card} attempt={attempt} />
        <strong title={card.name}>{card.name}</strong>
      </button>
      <AddToDeck card={card} />
      <span title={`${card.setName} ${card.number}`}>
        {card.setCode ?? card.setName} {card.number}
        {card.mark && ` · ${card.mark}`}
      </span>
      <span className={status} title={reason}>
        {LEGALITY_LABELS[status]}
      </span>
    </>
  )
}
