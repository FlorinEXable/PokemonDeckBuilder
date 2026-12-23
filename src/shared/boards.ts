import type { Board } from '../core/board/state'

export interface BoardSummary {
  id: number
  name: string
  /** ISO date and time. */
  updatedAt: string
}

export interface SavedBoard {
  id: number
  name: string
  board: Board
}
