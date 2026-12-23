import { z } from 'zod'
import {
  BENCH_SIZE,
  CONDITIONS,
  MAX_BENCH_SIZE,
  MAX_COUNTERS,
  MAX_NUMBER,
  SIDES,
  type Board,
  type BoardCard,
  type BoardDeck,
  type BoardPokemon,
  type BoardSide,
} from '../core/board/state'
import { WEAKNESS_CHANGES } from '../core/damage'
import type { SavedBoard } from '../shared/boards'
import { createBoard, getStoredBoard, noBoard, saveBoard, type StoredState } from './db/boards'
import type { Databases } from './db/databases'
import { nameCopy } from './decks'

/**
 * The form of a saved board. When `Board` changes, increase it, and turn older boards into the new form
 * in `readBoard`.
 */
export const BOARD_VERSION = 3

const text = z.string().max(10_000)
const count = (max: number) => z.number().int().min(0).max(max)
const key = z.number().int().positive()
const cardFields = { id: text, name: text, kind: text, setName: text, number: text }
const card: z.ZodType<BoardCard> = z.strictObject(cardFields)
const cards = z.array(card).max(10_000)
const deck: z.ZodType<BoardDeck> = z.strictObject({
  source: z.enum(['deck', 'opponent']),
  id: key,
  createdAt: text,
  name: text,
  cards: z
    .array(
      z.strictObject({
        ...cardFields,
        count: z.number().int().positive(),
        earlierStages: z.array(text).max(1000),
      }),
    )
    .max(10_000),
})
const pokemon: z.ZodType<BoardPokemon> = z.strictObject({
  key,
  card,
  energy: cards,
  tools: cards,
  counters: count(MAX_COUNTERS),
  conditions: z.array(z.enum(CONDITIONS)).max(CONDITIONS.length),
})
const side: z.ZodType<BoardSide> = z.strictObject({
  deck: deck.nullable(),
  active: pokemon.nullable(),
  bench: z.array(pokemon).max(MAX_BENCH_SIZE),
  benchSize: z.number().int().min(BENCH_SIZE).max(MAX_BENCH_SIZE),
  prizes: count(MAX_NUMBER),
  hand: count(MAX_NUMBER),
  discard: cards,
  played: cards,
  target: key.nullable(),
})
export const boardState: z.ZodType<Board> = z.strictObject({
  sides: z.strictObject({ opponent: side, you: side }),
  stadium: card.nullable(),
  turn: z.enum(SIDES),
  firstTurn: z.boolean(),
  nextKey: key,
  effects: z.record(
    text,
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.enum(['attacker', 'target', 'hp']), amount: text }),
      z.strictObject({ kind: z.literal('weakness'), change: z.enum(WEAKNESS_CHANGES) }),
      z.strictObject({ kind: z.literal('prevents') }),
      z.strictObject({ kind: z.literal('none') }),
    ]),
  ),
  harmless: z.array(text),
  attacks: z.record(
    text,
    z.strictObject({
      baseDamage: text.nullable(),
      counters: text,
      ignoresWeakness: z.boolean(),
      ignoresResistance: z.boolean(),
      ignoresTargetEffects: z.boolean(),
      complete: z.boolean(),
      answers: z.record(text, text),
    }),
  ),
})

/** The saved boards. A board is checked when it is read too, so a damaged one never reaches the screen. */
export function createBoardStore(user: Databases['user']) {
  /** Null when the board does not exist. */
  function get(id: number): SavedBoard | null {
    const stored = getStoredBoard(user, id)
    return stored ? { id, name: stored.name, board: readBoard(stored) } : null
  }

  /** Returns the id of the copy. */
  function copy(id: number): number {
    const stored = getStoredBoard(user, id)
    if (!stored) throw noBoard()
    return createBoard(user, nameCopy(stored.name), stored)
  }

  return {
    get,
    copy,
    /** Returns the id of the new board. */
    create: (name: string, board: Board) => createBoard(user, name, writeBoard(board)),
    save: (id: number, board: Board) => saveBoard(user, id, writeBoard(board)),
  }
}

const writeBoard = (board: Board): StoredState => ({
  version: BOARD_VERSION,
  state: JSON.stringify(board),
})

function readBoard({ version, state }: StoredState): Board {
  if (version > BOARD_VERSION) {
    throw new Error('This board was saved by a newer version of the app. Please update the app.')
  }
  try {
    let board: unknown = JSON.parse(state)
    // Version 1 did not know the first turn of the game.
    if (version < 2) board = { ...(board as object), firstTurn: false }
    // Version 2 asked nothing at the attacks.
    if (version < 3) {
      const { attacks } = board as { attacks: Record<string, object> }
      const asked = Object.entries(attacks).map(([key, entry]) => [key, { ...entry, answers: {} }])
      board = { ...(board as object), attacks: Object.fromEntries(asked) as unknown }
    }
    return boardState.parse(board)
  } catch {
    throw new Error('This board is damaged and cannot be opened.')
  }
}
