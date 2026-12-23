import { useContext } from 'react'
import type { CardListItem, GroupedCard } from '../../shared/browse'
import { AddToDeck } from './AddToDeck'
import { CardPicture } from './CardPicture'
import { CollectionContext } from './collectionContext'
import { DeckContext, DRAG_TYPE } from './deckContext'
import { capitalize, countLabel, LEGALITY_LABELS } from './labels'
import { OwnedCounts } from './OwnedCounts'

interface Props {
  /** A grouped card stands for all its printings. */
  card: CardListItem | GroupedCard
  showRarity?: boolean
  attempt?: number
  onOpen: (id: string) => void
}

/**
 * The contents of a list item: a picture that opens the card, and its main facts. With an open
 * deck, the card can be added to it. While counting the collection, the owned copies are below it.
 */
export function CardTile({ card, showRarity, attempt, onOpen }: Props) {
  const { status, reason } = card.legality
  const printings = 'printings' in card ? card.printings : undefined
  const rarity = card.rarity ? capitalize(card.rarity) : 'No rarity'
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
        {/* Before the button, which leaves no room beside the last two lines. */}
        {printings && printings.length > 1 && (
          <span>{countLabel(printings.length, 'printing')}</span>
        )}
        {showRarity && <span title={rarity}>{rarity}</span>}
        <AddToDeck card={card} printings={printings} />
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
