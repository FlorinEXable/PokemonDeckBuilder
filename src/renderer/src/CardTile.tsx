import type { CardListItem } from '../../shared/browse'
import { CardPicture } from './CardPicture'
import { LEGALITY_LABELS } from './labels'

interface Props {
  card: CardListItem
  attempt?: number
  onOpen: (id: string) => void
}

/** The contents of a list item: a picture that opens the card, and its main facts. */
export function CardTile({ card, attempt, onOpen }: Props) {
  const { status, reason } = card.legality
  return (
    <>
      <button
        type="button"
        className="open-card"
        aria-label={`${card.name}, ${card.setName} ${card.number}`}
        onClick={() => onOpen(card.id)}
      >
        <CardPicture card={card} attempt={attempt} />
        <strong title={card.name}>{card.name}</strong>
      </button>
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
