import { useContext } from 'react'
import type { CardListItem } from '../../shared/browse'
import { AddToDeck } from './AddToDeck'
import { CardPicture } from './CardPicture'
import { CollectionContext } from './collectionContext'
import { DeckContext, DRAG_TYPE } from './deckContext'
import { LEGALITY_LABELS } from './labels'
import { OwnedCounts } from './OwnedCounts'

interface Props {
  card: CardListItem
  attempt?: number
  onOpen: (id: string) => void
}

/**
 * The contents of a list item: a picture that opens the card, and its main facts. With an open
 * deck, the card can be added to it. While counting the collection, the owned copies are below it.
 */
export function CardTile({ card, attempt, onOpen }: Props) {
  const { status, reason } = card.legality
  const deckOpen = useContext(DeckContext) !== null
  const counting = useContext(CollectionContext)?.counting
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
      <div className="tile-facts">
        <AddToDeck card={card} />
        <span title={`${card.setName} ${card.number}`}>
          {card.setCode ?? card.setName} {card.number}
          {card.mark && ` · ${card.mark}`}
        </span>
        <span className={status} title={reason}>
          {LEGALITY_LABELS[status]}
        </span>
      </div>
      {counting && <OwnedCounts card={card} />}
    </>
  )
}
