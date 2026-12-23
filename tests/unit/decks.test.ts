import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { countCards, groupDeck } from '../../src/core/deck'
import type { CardCheck } from '../../src/core/rotation'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import {
  createDeck,
  deleteVersion,
  listDecks,
  listVersions,
  renameDeck,
  saveVersion,
} from '../../src/main/db/decks'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { setSetting } from '../../src/main/db/settings'
import { createDeckStore, MAX_UNDO } from '../../src/main/decks'
import { MAX_COPIES, MAX_DECK_NAME, type DeckCard, type DeckCardInfo } from '../../src/shared/decks'

const card = (id: string, changes: Partial<DeckCardInfo> = {}): DeckCardInfo => ({
  id,
  name: 'Pikachu',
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
  ...changes,
})

let folder: string
let databases: Databases
let stored: DeckCardInfo[]
let coming: { from: string; check: CardCheck }[]
let decks: ReturnType<typeof createDeckStore>

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-decks-'))
  databases = openDatabases(folder)
  stored = [card('mid-1'), card('mid-2', { name: 'Poké Ball', kind: 'Item' })]
  coming = []
  decks = createDeckStore(
    databases.user,
    (ids) => stored.filter(({ id }) => ids.includes(id)),
    () => coming,
  )
})

afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

const counts = (id: number) =>
  Object.fromEntries(decks.get(id)!.cards.map((item) => [item.id, item.count]))

describe('decks', () => {
  it('creates, renames and deletes decks', () => {
    const first = createDeck(databases.user, 'First')
    const second = createDeck(databases.user, 'Second')
    decks.changeCard(first, 'mid-1', 3)
    renameDeck(databases.user, second, 'Flabébé 100%')
    const list = listDecks(databases.user)
    expect(list).toHaveLength(2)
    expect(list).toContainEqual(expect.objectContaining({ id: first, name: 'First', cards: 3 }))
    expect(list).toContainEqual(
      expect.objectContaining({ id: second, name: 'Flabébé 100%', cards: 0 }),
    )

    decks.remove(first)
    expect(listDecks(databases.user).map(({ id }) => id)).toEqual([second])
    expect(decks.get(first)).toBeNull()
    expect(databases.user.prepare('SELECT * FROM deck_cards').all()).toEqual([])
    expect(() => renameDeck(databases.user, first, 'x')).toThrow('no longer exists')
  })

  it('lists the last changed deck first', () => {
    const [first, second] = ['First', 'Second'].map((name) => createDeck(databases.user, name))
    databases.user.exec(`UPDATE decks SET updated_at = '2026-01-01T00:00:00.000Z'`)
    expect(listDecks(databases.user).map(({ id }) => id)).toEqual([second, first])
    decks.changeCard(first!, 'mid-1', 1)
    expect(listDecks(databases.user).map(({ id }) => id)).toEqual([first, second])
  })

  it('copies a deck, which then changes apart from the original', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 2)
    const copy = decks.copy(id)
    expect(decks.get(copy)).toMatchObject({ id: copy, name: 'Deck (copy)' })
    decks.changeCard(copy, 'mid-1', 1)
    expect(counts(copy)).toEqual({ 'mid-1': 3 })
    expect(counts(id)).toEqual({ 'mid-1': 2 })

    const long = decks.copy(createDeck(databases.user, 'x'.repeat(MAX_DECK_NAME)))
    expect(decks.get(long)!.name).toMatch(/^x+ \(copy\)$/)
    expect(decks.get(long)!.name).toHaveLength(MAX_DECK_NAME)
    expect(() => decks.copy(999)).toThrow('no longer exists')
  })

  it('imports a deck, adding up lines with the same printing', () => {
    const id = decks.importCards('Imported', [
      { id: 'mid-1', count: 1 },
      { id: 'mid-2', count: 4 },
      { id: 'mid-1', count: 2 },
    ])
    expect(decks.get(id)).toMatchObject({ name: 'Imported', canUndo: false })
    expect(counts(id)).toEqual({ 'mid-1': 3, 'mid-2': 4 })
  })

  it('imports nothing when a card cannot be saved', () => {
    const known = { id: 'mid-1', count: 40 }
    expect(() => decks.importCards('x', [known, { id: 'mid-99', count: 1 }])).toThrow(
      'not in the card data',
    )
    expect(() => decks.importCards('x', [known, known])).toThrow('at most 60')
    expect(listDecks(databases.user)).toEqual([])
  })

  it('adds and removes copies', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 1)
    decks.changeCard(id, 'mid-1', 1)
    expect(decks.changeCard(id, 'mid-2', 1).cards).toHaveLength(2)
    expect(counts(id)).toEqual({ 'mid-1': 2, 'mid-2': 1 })
    decks.changeCard(id, 'mid-2', -1)
    decks.changeCard(id, 'mid-2', -1)
    expect(counts(id)).toEqual({ 'mid-1': 2 })
    decks.changeCard(id, 'mid-1', MAX_COPIES)
    expect(counts(id)).toEqual({ 'mid-1': MAX_COPIES })
  })

  it('refuses unknown cards and decks without changing anything', () => {
    const id = createDeck(databases.user, 'Deck')
    expect(() => decks.changeCard(id, 'mid-99', 1)).toThrow('not in the card data')
    expect(() => decks.changeCard(999, 'mid-1', 1)).toThrow('no longer exists')
    expect(databases.user.prepare('SELECT * FROM deck_cards').all()).toEqual([])
    decks.changeCard(id, 'mid-1', 1)
    expect(counts(id)).toEqual({ 'mid-1': 1 })
  })

  it('stays readable when a card leaves the card data', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 2)
    stored = []
    expect(decks.get(id)!.cards).toEqual([
      {
        id: 'mid-1',
        name: 'Pikachu',
        kind: '',
        setName: 'Set mid',
        setCode: 'MID',
        number: '1',
        mark: null,
        legality: { status: 'not-legal', reason: 'No longer in the card data' },
        stage: null,
        tags: [],
        evolvesFrom: [],
        attackTypes: [],
        canStart: false,
        hasOtherPrintings: false,
        rarity: null,
        count: 2,
        missing: true,
      },
    ])
    decks.changeCard(id, 'mid-1', -1)
    expect(counts(id)).toEqual({ 'mid-1': 1 })
  })

  it('shows the current card data, not the saved copy', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 1)
    stored = [card('mid-1', { name: 'Pikachu ex' })]
    expect(decks.get(id)!.cards[0]).toMatchObject({ name: 'Pikachu ex', missing: false })
  })

  it('adds decks to the data of the first app version', () => {
    const old = join(folder, 'old')
    const first = openDatabases(old, { cards: cardsMigrations, user: userMigrations.slice(0, 1) })
    setSetting(first.user, 'testValue', 'kept')
    first.close()
    const upgraded = openDatabases(old)
    expect(listDecks(upgraded.user)).toEqual([])
    expect(upgraded.user.prepare('SELECT value FROM settings').all()).toEqual([{ value: 'kept' }])
    upgraded.close()
  })
})

describe('undo', () => {
  it('takes back changes one by one, and only real ones', () => {
    const id = createDeck(databases.user, 'Deck')
    expect(decks.get(id)!.canUndo).toBe(false)
    decks.changeCard(id, 'mid-1', 2)
    decks.changeCard(id, 'mid-2', 1)
    // Changes nothing.
    decks.changeCard(id, 'mid-2', -1)
    decks.changeCard(id, 'mid-2', -1)
    expect(decks.undo(id)).toMatchObject({ canUndo: true })
    expect(counts(id)).toEqual({ 'mid-1': 2, 'mid-2': 1 })
    decks.undo(id)
    expect(counts(id)).toEqual({ 'mid-1': 2 })
    expect(decks.undo(id)).toMatchObject({ cards: [], canUndo: false })
    expect(decks.undo(id)).toMatchObject({ cards: [], canUndo: false })
    expect(() => decks.undo(999)).toThrow('no longer exists')
  })

  it('brings back a card that left the card data', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 1)
    stored = []
    decks.changeCard(id, 'mid-1', -1)
    expect(decks.undo(id).cards).toEqual([
      expect.objectContaining({ name: 'Pikachu', setCode: 'MID', count: 1, missing: true }),
    ])
  })

  it('is separate for each deck, also when a deleted deck leaves its id', () => {
    const first = createDeck(databases.user, 'First')
    const second = createDeck(databases.user, 'Second')
    decks.changeCard(first, 'mid-1', 1)
    decks.changeCard(second, 'mid-2', 1)
    decks.undo(first)
    expect(counts(second)).toEqual({ 'mid-2': 1 })
    decks.remove(second)
    expect(createDeck(databases.user, 'Third')).toBe(second)
    expect(decks.get(second)!.canUndo).toBe(false)
  })

  it('remembers a limited number of changes', () => {
    const id = createDeck(databases.user, 'Deck')
    for (let step = 0; step <= MAX_UNDO; step++) {
      decks.changeCard(id, 'mid-1', step % 2 ? -1 : 1)
    }
    for (let step = 0; step < MAX_UNDO; step++) {
      expect(decks.get(id)!.canUndo).toBe(true)
      decks.undo(id)
    }
    expect(decks.get(id)!.canUndo).toBe(false)
    expect(counts(id)).toEqual({ 'mid-1': 1 })
  })
})

describe('swapping printings', () => {
  it('replaces every copy, and can be undone', () => {
    stored.push(card('mid-3'))
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 3)
    decks.changeCard(id, 'mid-2', 1)
    decks.swapCard(id, 'mid-1', 'mid-3')
    expect(counts(id)).toEqual({ 'mid-2': 1, 'mid-3': 3 })
    decks.undo(id)
    expect(counts(id)).toEqual({ 'mid-1': 3, 'mid-2': 1 })
    decks.changeCard(id, 'mid-3', 1)
    decks.swapCard(id, 'mid-1', 'mid-3')
    expect(counts(id)).toEqual({ 'mid-2': 1, 'mid-3': 4 })
  })

  it('refuses a swap that would lose cards', () => {
    stored.push(card('mid-3'))
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 1)
    decks.changeCard(id, 'mid-3', MAX_COPIES)
    expect(() => decks.swapCard(id, 'mid-1', 'mid-3')).toThrow('at most 60')
    expect(() => decks.swapCard(id, 'mid-1', 'mid-99')).toThrow('not in the card data')
    expect(() => decks.swapCard(id, 'mid-2', 'mid-1')).toThrow('no longer in the deck')
    decks.swapCard(id, 'mid-1', 'mid-1')
    expect(counts(id)).toEqual({ 'mid-1': 1, 'mid-3': MAX_COPIES })
  })
})

describe('versions', () => {
  it('saves, restores and deletes versions', () => {
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'mid-1', 2)
    saveVersion(databases.user, id, 'Before')
    decks.changeCard(id, 'mid-1', -2)
    decks.changeCard(id, 'mid-2', 1)
    saveVersion(databases.user, id, 'After')
    const versions = listVersions(databases.user, id)
    expect(versions.map(({ name, cards }) => [name, cards])).toEqual([
      ['After', 1],
      ['Before', 2],
    ])

    expect(decks.restore(id, versions[1]!.id).canUndo).toBe(true)
    expect(counts(id)).toEqual({ 'mid-1': 2 })
    // Changing the deck leaves its versions alone.
    decks.changeCard(id, 'mid-1', 1)
    expect(listVersions(databases.user, id)).toEqual(versions)
    decks.undo(id)
    decks.undo(id)
    expect(counts(id)).toEqual({ 'mid-2': 1 })

    deleteVersion(databases.user, versions[1]!.id)
    expect(listVersions(databases.user, id)).toEqual([versions[0]])
    expect(() => decks.restore(id, versions[1]!.id)).toThrow('version no longer exists')
    expect(counts(id)).toEqual({ 'mid-2': 1 })
  })

  it('belong to one deck and disappear with it', () => {
    const first = createDeck(databases.user, 'First')
    const second = createDeck(databases.user, 'Second')
    decks.changeCard(first, 'mid-1', 1)
    saveVersion(databases.user, first, 'Saved')
    const [version] = listVersions(databases.user, first)
    expect(listVersions(databases.user, second)).toEqual([])
    expect(() => decks.restore(second, version!.id)).toThrow('version no longer exists')
    expect(() => saveVersion(databases.user, 999, 'x')).toThrow('deck no longer exists')
    decks.remove(first)
    for (const table of ['deck_versions', 'deck_version_cards']) {
      expect(databases.user.prepare(`SELECT * FROM ${table}`).all()).toEqual([])
    }
  })
})

describe('grouping a deck', () => {
  const inDeck = (id: string, count: number, changes: Partial<DeckCard> = {}): DeckCard => ({
    ...card(id),
    count,
    missing: false,
    ...changes,
  })

  it('groups by kind in a fixed order, then sorts by name and number', () => {
    const cards = [
      inDeck('a-1', 1, { kind: '', missing: true }),
      inDeck('a-2', 8, { kind: 'Basic Energy' }),
      inDeck('a-3', 1, { kind: 'New kind' }),
      inDeck('a-10', 2),
      inDeck('a-9', 1),
      inDeck('a-4', 3, { name: 'Abra' }),
      inDeck('a-5', 4, { kind: 'Item' }),
    ]
    expect(
      groupDeck(cards).map(({ kind, count, cards }) => [kind, count, cards.map(({ id }) => id)]),
    ).toEqual([
      ['Pokemon', 6, ['a-4', 'a-9', 'a-10']],
      ['Item', 4, ['a-5']],
      ['Basic Energy', 8, ['a-2']],
      ['New kind', 1, ['a-3']],
      [null, 1, ['a-1']],
    ])
    expect(countCards(cards)).toBe(20)
    expect(groupDeck([])).toEqual([])
  })
})
