import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addPokemon,
  addToPile,
  attach,
  NEW_BOARD,
  setAttackEntry,
  setCounters,
  setDeck,
  setFirstTurn,
  setStadium,
  setTarget,
  setTextEffect,
  toggleCondition,
  type Board,
  type BoardCard,
} from '../../src/core/board/state'
import { BOARD_VERSION, boardState, createBoardStore } from '../../src/main/boards'
import { deleteBoard, listBoards, renameBoard } from '../../src/main/db/boards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { deleteDeck, createDeck } from '../../src/main/db/decks'

const ref = (name: string): BoardCard => ({
  id: name,
  name,
  kind: 'Pokemon',
  setName: 'Set',
  number: '1',
})

/** A board with something in every field. */
function fullBoard(deckId = 1): Board {
  let board = addPokemon(NEW_BOARD, 'you', 'active', ref('Flabébé'))
  board = addPokemon(board, 'opponent', 'active', ref('Tangela'))
  board = addPokemon(board, 'opponent', 'bench', ref('Meganium'))
  board = setDeck(board, 'you', {
    source: 'deck',
    id: deckId,
    createdAt: '2026-01-01T00:00:00.000Z',
    name: 'Fairies',
    cards: [{ ...ref('Flabébé'), count: 4, earlierStages: [] }],
  })
  board = attach(board, 1, 'energy', ref('Jet Energy'))
  board = attach(board, 1, 'tools', ref('Maximum Belt'))
  board = toggleCondition(setCounters(board, 1, 3), 1, 'Asleep')
  board = addToPile(board, 'you', 'discard', ref('Tangela'))
  board = addToPile(board, 'opponent', 'played', ref('Lost Card'))
  board = setFirstTurn(board, true)
  board = setTarget(setStadium(board, ref('Postwick')), 'you', 3)
  board = setAttackEntry(board, 'attack', {
    baseDamage: '60',
    complete: true,
    answers: { heads: '2' },
  })
  const effects = [
    { kind: 'attacker', amount: '+50' },
    { kind: 'target', amount: 'x' },
    { kind: 'hp', amount: '' },
    { kind: 'weakness', change: '×4' },
    { kind: 'prevents' },
    { kind: 'none' },
  ] as const
  effects.forEach((effect, index) => {
    board = setTextEffect(board, { key: `text ${index}`, textKey: 'text' }, effect)
  })
  return setTextEffect(board, { key: 'other', textKey: 'other' }, 'never')
}

let folder: string
let databases: Databases

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-test-'))
  databases = openDatabases(folder)
})

afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('saved boards', () => {
  it('come back as they were, also after their deck is deleted', () => {
    const boards = createBoardStore(databases.user)
    const deckId = createDeck(databases.user, 'Fairies')
    const board = fullBoard(deckId)
    const id = boards.create('Opening', boardState.parse(board))
    deleteDeck(databases.user, deckId)
    databases.close()
    databases = openDatabases(folder)
    expect(createBoardStore(databases.user).get(id)).toEqual({ id, name: 'Opening', board })
  })

  it('can be replaced, copied, renamed and deleted', () => {
    const { user } = databases
    const boards = createBoardStore(user)
    const id = boards.create('Opening', NEW_BOARD)
    const copy = boards.copy(id)
    boards.save(id, fullBoard())
    renameBoard(user, id, 'Endgame')
    expect(boards.get(id)).toEqual({ id, name: 'Endgame', board: fullBoard() })
    expect(boards.get(copy)).toEqual({ id: copy, name: 'Opening (copy)', board: NEW_BOARD })
    expect(
      listBoards(user)
        .map(({ name }) => name)
        .sort(),
    ).toEqual(['Endgame', 'Opening (copy)'])

    deleteBoard(user, id)
    expect(boards.get(id)).toBeNull()
    expect(listBoards(user)).toHaveLength(1)
    const gone = 'This board no longer exists.'
    expect(() => boards.save(id, NEW_BOARD)).toThrow(gone)
    expect(() => boards.copy(id)).toThrow(gone)
    expect(() => renameBoard(user, id, 'Lost')).toThrow(gone)
  })

  it('of version 1 did not know the first turn', () => {
    const boards = createBoardStore(databases.user)
    const id = boards.create('Old', NEW_BOARD)
    const { firstTurn, ...old } = { ...fullBoard(), attacks: {} }
    expect(firstTurn).toBe(true)
    databases.user
      .prepare('UPDATE boards SET version = 1, state = ? WHERE id = ?')
      .run(JSON.stringify(old), id)
    expect(boards.get(id)?.board).toEqual({ ...old, firstTurn: false })
  })

  it('of version 2 had no answers', () => {
    const boards = createBoardStore(databases.user)
    const id = boards.create('Old', NEW_BOARD)
    const board = fullBoard()
    const { answers, ...entry } = board.attacks['attack']!
    expect(answers).toEqual({ heads: '2' })
    databases.user
      .prepare('UPDATE boards SET version = 2, state = ? WHERE id = ?')
      .run(JSON.stringify({ ...board, attacks: { attack: entry } }), id)
    expect(boards.get(id)?.board).toEqual({
      ...board,
      attacks: { attack: { ...entry, answers: {} } },
    })
  })

  it('are listed with the last changed first', () => {
    const boards = createBoardStore(databases.user)
    const first = boards.create('First', NEW_BOARD)
    boards.create('Second', NEW_BOARD)
    const setTime = databases.user.prepare('UPDATE boards SET updated_at = ?')
    setTime.run('2026-01-01T00:00:00.000Z')
    boards.save(first, fullBoard())
    expect(listBoards(databases.user).map(({ name }) => name)).toEqual(['First', 'Second'])
  })

  it('are refused when they are damaged or from a newer version, without losing the others', () => {
    const boards = createBoardStore(databases.user)
    const id = boards.create('Broken', NEW_BOARD)
    const other = boards.create('Good', NEW_BOARD)
    const change = databases.user.prepare('UPDATE boards SET version = ?, state = ? WHERE id = ?')
    for (const state of ['{', '{}', JSON.stringify({ ...NEW_BOARD, turn: 'nobody' })]) {
      change.run(BOARD_VERSION, state, id)
      expect(() => boards.get(id)).toThrow('damaged')
    }
    change.run(BOARD_VERSION + 1, JSON.stringify(NEW_BOARD), id)
    expect(() => boards.get(id)).toThrow('newer version')
    expect(listBoards(databases.user)).toHaveLength(2)
    expect(boards.get(other)?.board).toEqual(NEW_BOARD)
  })
})

it('checks a board before it is saved', () => {
  expect(boardState.parse(fullBoard())).toEqual(fullBoard())
  const wrong = [
    { ...NEW_BOARD, extra: 1 },
    { ...NEW_BOARD, nextKey: 1.5 },
    { ...NEW_BOARD, effects: { text: { kind: 'weakness', change: '×9' } } },
    { ...NEW_BOARD, sides: { you: NEW_BOARD.sides.you } },
  ]
  for (const board of wrong) expect(boardState.safeParse(board).success).toBe(false)
})
