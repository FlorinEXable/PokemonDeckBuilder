import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addRecords, countGames, formatRecord, winRate } from '../../src/core/record'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { createDeck, listDecks, listVersions, saveVersion } from '../../src/main/db/decks'
import {
  addGame,
  createOpponent,
  deleteGame,
  deleteOpponent,
  renameOpponent,
  saveMatchupText,
  updateGame,
} from '../../src/main/db/matchups'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { createDeckStore } from '../../src/main/decks'
import { createMatchupStore } from '../../src/main/matchups'
import type { DeckCardInfo } from '../../src/shared/decks'
import type { NewGame } from '../../src/shared/matchups'

const card = (id: string, name: string): DeckCardInfo => ({
  id,
  name,
  kind: 'Pokemon',
  setName: 'Set mid',
  setCode: 'MID',
  number: id.split('-')[1]!,
  mark: 'H',
  legality: { status: 'legal', reason: 'Regulation mark H is legal' },
  stage: 'Basic',
  tags: [],
  evolvesFrom: [],
  attackTypes: [],
  canStart: false,
  hasOtherPrintings: false,
  rarity: null,
})

const game = (changes: Partial<NewGame> = {}): NewGame => ({
  result: 'win',
  playedOn: '2026-12-20',
  wentFirst: null,
  note: '',
  ...changes,
})

describe('record', () => {
  it('counts wins, losses and ties', () => {
    const results = (['win', 'loss', 'win', 'tie'] as const).map((result) => ({ result }))
    const record = countGames(results)
    expect(record).toEqual({ wins: 2, losses: 1, ties: 1 })
    expect(formatRecord(record)).toBe('2-1-1')
    expect(addRecords([record, { wins: 1, losses: 0, ties: 2 }])).toEqual({
      wins: 3,
      losses: 1,
      ties: 3,
    })
  })

  it('counts a tie as a game that was not won, and has no rate without games', () => {
    expect(winRate({ wins: 2, losses: 1, ties: 1 })).toBe(0.5)
    expect(winRate({ wins: 0, losses: 0, ties: 3 })).toBe(0)
    expect(winRate(addRecords([]))).toBeNull()
  })
})

describe('matchups', () => {
  let folder: string
  let databases: Databases
  let stored: DeckCardInfo[]
  let decks: ReturnType<typeof createDeckStore>
  let matchups: ReturnType<typeof createMatchupStore>
  let deck: number
  let opponent: number

  const rows = (table: string) => databases.user.prepare(`SELECT * FROM ${table}`).all()

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'deck-builder-matchups-'))
    databases = openDatabases(folder)
    stored = [card('mid-1', 'Pikachu'), card('mid-2', 'Dreepy')]
    const listCards = (ids: string[]) => stored.filter(({ id }) => ids.includes(id))
    decks = createDeckStore(databases.user, listCards, () => [])
    matchups = createMatchupStore(databases.user, listCards)
    deck = createDeck(databases.user, 'Mine')
    opponent = createOpponent(databases.user, 'Dragapult')
  })

  afterEach(() => {
    databases.close()
    rmSync(folder, { recursive: true, force: true })
  })

  it('starts empty, and lists opposing decks by name for every deck', () => {
    createOpponent(databases.user, 'Charizard')
    renameOpponent(databases.user, opponent, 'dragapult ex')
    expect(matchups.list(deck).map(({ name }) => name)).toEqual(['Charizard', 'dragapult ex'])
    expect(matchups.list(deck)[1]).toEqual({
      opponentId: opponent,
      name: 'dragapult ex',
      cards: 0,
      record: { wins: 0, losses: 0, ties: 0 },
      hasText: false,
      allGames: 0,
      allTexts: 0,
    })
    expect(matchups.get(deck, opponent)).toEqual({
      opponent: { id: opponent, name: 'dragapult ex', createdAt: expect.any(String), cards: [] },
      plan: '',
      notes: '',
      games: [],
    })
    expect(matchups.get(deck, 999)).toBeNull()
    expect(() => renameOpponent(databases.user, 999, 'x')).toThrow('no longer exists')
  })

  it('keeps the plans, notes and games of each deck apart', () => {
    const other = createDeck(databases.user, 'Other')
    saveMatchupText(databases.user, deck, opponent, { plan: 'Attack', notes: '' })
    saveMatchupText(databases.user, deck, opponent, { plan: 'Attack', notes: 'Flabébé' })
    addGame(databases.user, deck, opponent, game())
    addGame(databases.user, other, opponent, game({ result: 'loss' }))

    expect(matchups.get(deck, opponent)).toMatchObject({ plan: 'Attack', notes: 'Flabébé' })
    expect(matchups.get(other, opponent)).toMatchObject({ plan: '', notes: '' })
    expect(matchups.list(deck)[0]).toMatchObject({
      record: { wins: 1, losses: 0, ties: 0 },
      hasText: true,
      allGames: 2,
      allTexts: 1,
    })
    expect(matchups.list(other)[0]).toMatchObject({
      record: { wins: 0, losses: 1, ties: 0 },
      hasText: false,
    })

    saveMatchupText(databases.user, deck, opponent, { plan: '', notes: ' ' })
    expect(rows('matchups')).toEqual([])
  })

  it('records, changes and deletes games, last played first', () => {
    addGame(databases.user, deck, opponent, game({ playedOn: '2026-12-20', wentFirst: true }))
    addGame(databases.user, deck, opponent, game({ playedOn: '2026-12-22', result: 'tie' }))
    addGame(databases.user, deck, opponent, game({ playedOn: '2026-12-20', wentFirst: false }))
    const list = () => matchups.get(deck, opponent)!.games
    expect(list().map(({ playedOn, wentFirst }) => [playedOn, wentFirst])).toEqual([
      ['2026-12-22', null],
      ['2026-12-20', false],
      ['2026-12-20', true],
    ])

    const { id } = list()[0]!
    const changed = game({ result: 'loss', playedOn: '2026-12-19', note: 'No Energy' })
    updateGame(databases.user, id, changed)
    expect(list()[2]).toEqual({ id, ...changed })
    deleteGame(databases.user, id)
    expect(list()).toHaveLength(2)
    expect(() => updateGame(databases.user, id, changed)).toThrow('no longer exists')
  })

  it('refuses plans and games for a deck that is gone', () => {
    decks.remove(deck)
    const text = { plan: 'x', notes: '' }
    expect(() => addGame(databases.user, deck, opponent, game())).toThrow('no longer exists')
    expect(() => saveMatchupText(databases.user, deck, opponent, text)).toThrow('no longer exists')
  })

  it('saves, replaces and removes a card list', () => {
    matchups.setCards(opponent, [
      { id: 'mid-2', count: 3 },
      { id: 'mid-2', count: 1 },
    ])
    expect(matchups.opponents()).toMatchObject([
      { name: 'Dragapult', cards: [{ id: 'mid-2', name: 'Dreepy', count: 4, missing: false }] },
    ])
    expect(matchups.list(deck)[0]!.cards).toBe(4)

    // An unknown card must not empty the list.
    expect(() => matchups.setCards(opponent, [{ id: 'gone-1', count: 1 }])).toThrow()
    expect(matchups.list(deck)[0]!.cards).toBe(4)

    matchups.setCards(opponent, [{ id: 'mid-1', count: 2 }])
    stored = []
    expect(matchups.get(deck, opponent)!.opponent.cards).toMatchObject([
      { id: 'mid-1', name: 'Pikachu', count: 2, missing: true },
    ])
    matchups.setCards(opponent, [])
    expect(matchups.list(deck)[0]!.cards).toBe(0)
    expect(() => matchups.setCards(999, [])).toThrow('no longer exists')
  })

  it('copies plans and notes with a deck, but not its games', () => {
    saveMatchupText(databases.user, deck, opponent, { plan: 'Attack', notes: 'Fast' })
    addGame(databases.user, deck, opponent, game())
    const copy = decks.copy(deck)
    expect(matchups.get(copy, opponent)).toMatchObject({ plan: 'Attack', notes: 'Fast', games: [] })
    saveMatchupText(databases.user, copy, opponent, { plan: 'Wait', notes: '' })
    expect(matchups.get(deck, opponent)).toMatchObject({ plan: 'Attack', notes: 'Fast' })
    expect(matchups.get(deck, opponent)!.games).toHaveLength(1)
  })

  it('leaves matchups alone when a version is restored', () => {
    decks.changeCard(deck, 'mid-1', 1)
    saveVersion(databases.user, deck, 'Before')
    saveMatchupText(databases.user, deck, opponent, { plan: 'Attack', notes: '' })
    addGame(databases.user, deck, opponent, game())
    const before = matchups.get(deck, opponent)
    decks.changeCard(deck, 'mid-1', 1)
    decks.restore(deck, listVersions(databases.user, deck)[0]!.id)
    decks.undo(deck)
    expect(matchups.get(deck, opponent)).toEqual(before)
  })

  it('deletes matchups with a deck or an opposing deck, and counts them first', () => {
    const second = createOpponent(databases.user, 'Charizard')
    matchups.setCards(second, [{ id: 'mid-1', count: 1 }])
    for (const id of [opponent, second]) {
      saveMatchupText(databases.user, deck, id, { plan: 'x', notes: '' })
      addGame(databases.user, deck, id, game())
    }
    expect(listDecks(databases.user)).toMatchObject([{ id: deck, games: 2, plans: 2 }])

    deleteOpponent(databases.user, second)
    expect(rows('opponent_cards')).toEqual([])
    expect(listDecks(databases.user)).toMatchObject([{ id: deck, games: 1, plans: 1 }])

    decks.remove(deck)
    expect(rows('matchups')).toEqual([])
    expect(rows('games')).toEqual([])
    expect(matchups.opponents()).toHaveLength(1)
  })
})

it('adds matchups to existing data without changing the decks', () => {
  const folder = mkdtempSync(join(tmpdir(), 'deck-builder-matchups-'))
  try {
    const old = openDatabases(folder, { cards: cardsMigrations, user: userMigrations.slice(0, 4) })
    old.user.exec(`
      INSERT INTO decks VALUES (7, 'Old deck', 'standard', '2026-12-01', '2026-12-02');
      INSERT INTO deck_cards VALUES (7, 'mid-1', 4, 'Pikachu', 'Set mid', 'MID', '1');
    `)
    old.close()

    const upgraded = openDatabases(folder)
    expect(existsSync(join(folder, 'user.v4.backup.db'))).toBe(true)
    expect(listDecks(upgraded.user)).toEqual([
      {
        id: 7,
        name: 'Old deck',
        createdAt: '2026-12-01',
        updatedAt: '2026-12-02',
        cards: 4,
        games: 0,
        plans: 0,
      },
    ])
    upgraded.close()
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
