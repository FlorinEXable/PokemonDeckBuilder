import { NEW_BOARD, type Board } from './state'

const MAX_UNDO = 200

export interface BoardHistory {
  board: Board
  /** The boards before the last changes, oldest first. */
  past: readonly Board[]
  /** What the last change was about, if the next one can join it. */
  field: string | null
}

export const NEW_HISTORY: BoardHistory = { board: NEW_BOARD, past: [], field: null }

/** Starts with another board. The changes before it cannot be undone any more. */
export const openHistory = (board: Board): BoardHistory => ({ ...NEW_HISTORY, board })

/** Changes in a row to the same `field`, such as the keys typed in it, are undone together. */
export function changeBoard(
  history: BoardHistory,
  change: (board: Board) => Board,
  field: string | null = null,
): BoardHistory {
  const board = change(history.board)
  if (board === history.board) return history
  if (field !== null && field === history.field) return { ...history, board }
  return { board, past: [...history.past, history.board].slice(-MAX_UNDO), field }
}

/** Takes back the last change, if there is one. */
export function undoBoard(history: BoardHistory): BoardHistory {
  const board = history.past.at(-1)
  return board ? { board, past: history.past.slice(0, -1), field: null } : history
}
