import { useState, type DragEvent } from 'react'

/** Marks a card dragged from a list of cards, so that nothing else can be dropped on a deck. */
export const CARD_DRAG = 'application/x-pokemon-card'
/** Marks a card dragged out of the deck. The deck does not accept it, so it cannot add a copy. */
export const DECK_CARD_DRAG = 'application/x-pokemon-deck-card'

const EFFECTS = { [CARD_DRAG]: 'copy', [DECK_CARD_DRAG]: 'move' } as const
type DragType = keyof typeof EFFECTS

export function startDrag(event: DragEvent, type: DragType, cardId: string) {
  event.dataTransfer.setData(type, cardId)
  event.dataTransfer.effectAllowed = EFFECTS[type]
}

/** Lets cards of one type be dropped on an element. `dropping` is true while one is above it. */
export function useCardDrop(type: DragType, onCard: (cardId: string) => void) {
  const [dropping, setDropping] = useState(false)
  const handlers = {
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes(type)) return
      // Allows dropping here.
      event.preventDefault()
      event.dataTransfer.dropEffect = EFFECTS[type]
      setDropping(true)
    },
    onDragLeave(event: DragEvent) {
      // Also fires when moving to something inside the element.
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
    },
    onDrop(event: DragEvent) {
      setDropping(false)
      const id = event.dataTransfer.getData(type)
      if (!id) return
      event.preventDefault()
      onCard(id)
    },
  }
  return { dropping, handlers }
}
