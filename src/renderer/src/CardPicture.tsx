import { useEffect, useState } from 'react'
import { cardImageUrl } from '../../shared/api'
import type { CardListItem } from '../../shared/browse'

/** Cards that fly past while scrolling fast are gone before their picture is requested. */
const PICTURE_DELAY_MS = 100

interface Props {
  card: Pick<CardListItem, 'id' | 'name' | 'setName' | 'number'>
  /** A picture that failed is tried again when this changes. */
  attempt?: number
}

export function CardPicture({ card, attempt = 0 }: Props) {
  const [wanted, setWanted] = useState(false)
  const [failedAttempt, setFailedAttempt] = useState<number>()

  useEffect(() => {
    const timer = setTimeout(() => setWanted(true), PICTURE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  if (!wanted) return <div className="picture" />
  if (failedAttempt === attempt) return <div className="picture missing">No picture available</div>
  return (
    <img
      className="picture"
      src={cardImageUrl(card.id)}
      alt={`${card.name}, ${card.setName} ${card.number}`}
      decoding="async"
      // Dragging takes the card around it, not the picture file.
      draggable={false}
      onError={() => setFailedAttempt(attempt)}
    />
  )
}
