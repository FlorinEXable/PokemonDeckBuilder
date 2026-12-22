import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { countCards, groupDeck } from '../../src/core/deck'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { createDeck, deleteDeck, listDecks, renameDeck } from '../../src/main/db/decks'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { setSetting } from '../../src/main/db/settings'
import { createDeckStore } from '../../src/main/decks'
import type { CardListItem } from '../../src/shared/browse'
import { MAX_COPIES, MAX_DECK_NAME, type DeckCard } from '../../src/shared/decks'

const card = (id: string, changes: Partial<CardListItem> = {}): CardListItem => ({
  id,
  name: 'Pikachu',
  kind: 'Pokemon',
  setName: 'Set mid',
  setCode: 'MID',
  number: id.split('-')[1]!,
  mark: 'H',
  legality: { status: 'legal', reason: 'Regulation mark H is legal' },
  ...changes,
})

let folder: string
let databases: Databases
let stored: CardListItem[]
let decks: ReturnType<typeof createDeckStore>

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-decks-'))
  databases = openDatabases(folder)
  stored = [card('mid-1'), card('mid-2', { name: 'Poké Ball', kind: 'Item' })]
  decks = createDeckStore(databases.user, (ids) => stored.filter(({ id }) => ids.includes(id)))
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

    deleteDeck(databases.user, first)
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
        legality: { status: 'not-legal', reason: 'This card is no longer in the card data' },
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
