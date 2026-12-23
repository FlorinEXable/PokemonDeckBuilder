import { useState, type DragEvent } from 'react'
import type { SideName } from '../../core/board/state'

/** Marks a card dragged from a list of cards, so that nothing else can be dropped on a deck. */
export const CARD_DRAG = 'application/x-pokemon-card'
/** Marks a card dragged out of the deck. The deck does not accept it, so it cannot add a copy. */
export const DECK_CARD_DRAG = 'application/x-pokemon-deck-card'

/**
 * The marks of what is dragged on the board. The side and the place are part of them, because only the
 * mark can be read before the drop, and a place shows whether it accepts what is above it.
 */
export const boardPokemonDrag = (side: SideName, from: 'active' | 'bench') =>
  `application/x-pokemon-board-${side}-${from}` as const
export const boardEnergyDrag = (side: SideName) =>
  `application/x-pokemon-board-${side}-energy` as const

type DragType =
  | typeof CARD_DRAG
  | typeof DECK_CARD_DRAG
  | ReturnType<typeof boardPokemonDrag>
  | ReturnType<typeof boardEnergyDrag>

/** Energy can be dragged from a list again and again. A Pokémon leaves its place. */
const effectOf = (type: string) =>
  type === CARD_DRAG || type.endsWith('-energy') ? 'copy' : 'move'

/** `data` says what is dragged, such as a card id. */
export function startDrag(event: DragEvent, type: DragType, data: string) {
  event.dataTransfer.setData(type, data)
  event.dataTransfer.effectAllowed = effectOf(type)
}

/** What an element accepts, and what to do with it. */
export type Drops = readonly (readonly [type: DragType, onDrop: (data: string) => void])[]

/** Lets cards of one type be dropped on an element. `dropping` is true while one is above it. */
export const useCardDrop = (type: DragType, onCard: (cardId: string) => void) =>
  useDrops([[type, onCard]])

/** The same for several types. */
export function useDrops(drops: Drops) {
  const [dropping, setDropping] = useState(false)
  const find = (event: DragEvent) => drops.find(([type]) => event.dataTransfer.types.includes(type))
  const handlers = {
    onDragOver(event: DragEvent) {
      const found = find(event)
      if (!found) return
      // Allows dropping here.
      event.preventDefault()
      event.dataTransfer.dropEffect = effectOf(found[0])
      setDropping(true)
    },
    onDragLeave(event: DragEvent) {
      // Also fires when moving to something inside the element.
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
    },
    onDrop(event: DragEvent) {
      setDropping(false)
      const found = find(event)
      const data = found && event.dataTransfer.getData(found[0])
      if (!data) return
      event.preventDefault()
      found[1](data)
    },
  }
  return { dropping, handlers }
}
