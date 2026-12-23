import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { countableVariants } from '../../src/core/collection'
import { createCardBrowser } from '../../src/main/cards/browse'
import { createCollectionStore } from '../../src/main/collection'
import { getVariants } from '../../src/main/db/browseQueries'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { createDeckStore } from '../../src/main/decks'
import { getFormat } from '../../src/main/formats'
import type { UpdateSummary } from '../../src/shared/api'
import { EMPTY_QUERY, type CardQuery } from '../../src/shared/browse'
import type { Card } from '../../src/shared/cards'
import { MAX_OWNED } from '../../src/shared/collection'

const SET = {
  id: 'mid',
  name: 'Set mid',
  seriesId: 'sv',
  seriesName: 'S&V',
  liveCode: 'MID',
  releaseDate: '2024-03-22',
  legalFrom: null,
  logo: null,
  symbol: null,
}

const card = (number: string, name: string, changes: Partial<Card> = {}): Card => ({
  id: `mid-${number}`,
  setId: 'mid',
  number,
  name,
  category: 'Pokemon',
  hp: 60,
  stage: 'Basic',
  evolvesFrom: null,
  retreat: 1,
  mark: 'H',
  rarity: 'Common',
  artist: null,
  trainerType: null,
  energyType: null,
  effect: null,
  image: null,
  types: ['Lightning'],
  attacks: [],
  abilities: [],
  weaknesses: [],
  resistances: [],
  tags: [],
  variants: ['normal', 'reverse'],
  ...changes,
})
const other = { hp: null, stage: null, retreat: null, types: [] }
const trainer = (number: string, name: string) =>
  card(number, name, { category: 'Trainer', trainerType: 'Item', ...other })
const energy = (number: string, name: string, energyType: 'Basic' | 'Special') =>
  card(number, name, { category: 'Energy', energyType, ...other })

/** 1 and 2 are the same card. 3 only shares their name. */
const CARDS = [
  card('1', 'Pikachu'),
  card('2', 'Pikachu', { rarity: 'Illustration rare', variants: ['holo'] }),
  card('3', 'Pikachu', { hp: 70 }),
  trainer('4', 'Poké Ball'),
  trainer('5', 'Poké Ball'),
  energy('6', 'Basic Fire Energy', 'Basic'),
  energy('7', 'Jet Energy', 'Special'),
  card('8', 'Eevee', { variants: [] }),
]

let folder: string
let databases: Databases
let decks: ReturnType<typeof createDeckStore>
let browser: ReturnType<typeof createCardBrowser>
let collection: ReturnType<typeof createCollectionStore>

let updates = 0
const save = (cards: Card[], sets = [SET]) =>
  saveCards(databases.cards, { sets, cards }, {
    updates: ++updates,
  } as never as UpdateSummary)

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-collection-'))
  databases = openDatabases(folder)
  save(CARDS)
  browser = createCardBrowser(
    databases.cards,
    () => getFormat('standard'),
    () => '2026-12-23',
    () => collection.getOwnedIds(),
  )
  decks = createDeckStore(databases.user, browser.listForDeck, () => [])
  collection = createCollectionStore(
    databases.user,
    {
      list: browser.list,
      getVariants: () => getVariants(databases.cards),
      getCardGroups: browser.getCardGroups,
      listPrintings: browser.listPrintings,
      getPrice: () => null,
    },
    decks.listCardLists,
  )
})

afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

const deck = (name: string, counts: Record<string, number>) =>
  decks.importCards(
    name,
    Object.entries(counts).map(([number, count]) => ({ id: `mid-${number}`, count })),
  )
const own = (number: string, variant: string, count: number) =>
  collection.change(`mid-${number}`, variant, count)
const counts = () =>
  Object.fromEntries(
    collection.get().owned.map(({ cardId, variant, count }) => [`${cardId} ${variant}`, count]),
  )
/** [name, needed, owned, missing] of every card. */
const summary = (id: number) =>
  collection
    .getNeeds(id)!
    .cards.map(({ name, needed, owned, missing }) => [name, needed, owned, missing])

describe('owned copies', () => {
  it('counts each variant of a printing apart', () => {
    own('1', 'normal', 1)
    own('1', 'normal', 2)
    own('1', 'reverse', 1)
    expect(counts()).toEqual({ 'mid-1 normal': 3, 'mid-1 reverse': 1 })
    own('1', 'normal', -1)
    expect(own('1', 'reverse', -5)).toEqual([
      expect.objectContaining({ cardId: 'mid-1', variant: 'normal', count: 2 }),
    ])
    own('1', 'normal', MAX_OWNED)
    expect(counts()).toEqual({ 'mid-1 normal': MAX_OWNED })
  })

  it('refuses unknown cards and variants', () => {
    expect(() => own('99', 'normal', 1)).toThrow('not in the card data')
    expect(() => own('2', 'normal', 1)).toThrow('does not have this variant')
    expect(counts()).toEqual({})
  })

  it('offers the known variants in order, and never loses an owned one', () => {
    expect(countableVariants(['reverse', 'normal', 'holo'], [])).toEqual([
      'normal',
      'holo',
      'reverse',
    ])
    expect(countableVariants(['new', 'reverse'], ['holo'])).toEqual(['holo', 'reverse', 'new'])
    expect(countableVariants([], [])).toEqual(['normal'])
    own('8', 'normal', 1)
    expect(counts()).toEqual({ 'mid-8 normal': 1 })
    expect(collection.get().variants).toMatchObject({ 'mid-2': ['holo'], 'mid-8': [] })

    own('1', 'reverse', 2)
    save([card('1', 'Pikachu', { variants: ['normal'] }), ...CARDS.slice(1)])
    own('1', 'reverse', -1)
    expect(counts()).toMatchObject({ 'mid-1 reverse': 1 })
  })

  it('stays when a card leaves the card data, and can still be removed', () => {
    own('1', 'normal', 2)
    save(CARDS.slice(1))
    expect(collection.get().owned).toEqual([
      {
        cardId: 'mid-1',
        variant: 'normal',
        count: 2,
        name: 'Pikachu',
        setName: 'Set mid',
        setCode: 'MID',
        number: '1',
      },
    ])
    expect(collection.get().variants).not.toHaveProperty('mid-1')
    own('1', 'normal', -2)
    expect(counts()).toEqual({})
  })

  it('filters the card browser by printing', () => {
    own('2', 'holo', 1)
    const ids = (owned: CardQuery['owned']) =>
      browser.search({ ...EMPTY_QUERY, text: 'pikachu', owned }).map(({ id }) => id)
    expect(ids(['owned'])).toEqual(['mid-2'])
    expect(ids(['not-owned'])).toEqual(['mid-1', 'mid-3'])
    expect(ids(['owned', 'not-owned'])).toHaveLength(3)
    expect(ids([])).toHaveLength(3)
  })

  it('filters by the whole card when each card is shown once', () => {
    const ids = (query: Partial<CardQuery>) =>
      browser.searchGroups({ ...EMPTY_QUERY, text: 'pikachu', ...query }).cards.map(({ id }) => id)
    own('2', 'holo', 1)
    expect(ids({ owned: ['owned'] })).toEqual(['mid-1'])
    expect(ids({ owned: ['not-owned'] })).toEqual(['mid-3'])
    expect(ids({ owned: ['owned', 'not-owned'] })).toEqual(['mid-1', 'mid-3'])
    // The user owns another printing than the one that matches.
    const common = { rarities: ['Common'] }
    expect(ids({ owned: ['owned'], ...common })).toEqual(['mid-1'])
    expect(ids({ owned: ['not-owned'], ...common })).toEqual(['mid-3'])
  })

  it('counts a refused printing only for itself when each card is shown once', () => {
    // My First Battle is not legal.
    const refused = card('9', 'Pikachu', { id: 'mfb-9', setId: 'mfb' })
    save([...CARDS, refused], [SET, { ...SET, id: 'mfb', name: 'My First Battle' }])
    const ids = (owned: CardQuery['owned']) =>
      browser.searchGroups({ ...EMPTY_QUERY, text: 'pikachu', owned }).cards.map(({ id }) => id)
    collection.change('mfb-9', 'normal', 1)
    expect(ids(['owned'])).toEqual(['mfb-9'])
    expect(ids(['not-owned'])).toEqual(['mid-1', 'mid-3'])
    collection.change('mfb-9', 'normal', -1)
    own('1', 'normal', 1)
    expect(ids(['owned'])).toEqual(['mid-1'])
    expect(ids(['not-owned']).sort()).toEqual(['mfb-9', 'mid-3'])

    // Copies of a card that left the card data belong to no group.
    save(CARDS.slice(1))
    expect(ids(['owned'])).toEqual([])
  })

  it('is added to the data of the previous app version, which keeps its decks', () => {
    const old = join(folder, 'old')
    const user = userMigrations.slice(0, 5)
    const before = openDatabases(old, { cards: cardsMigrations, user })
    before.user.exec(`INSERT INTO decks VALUES (1, 'Kept', 'standard', '', '')`)
    before.close()
    const upgraded = openDatabases(old)
    expect(upgraded.user.prepare('SELECT name FROM decks').all()).toEqual([{ name: 'Kept' }])
    expect(upgraded.user.prepare('SELECT * FROM collection').all()).toEqual([])
    upgraded.close()
  })
})

describe('missing cards', () => {
  it('compares a deck that mixes owned and unowned cards', () => {
    const id = deck('Deck', { 1: 2, 2: 2, 3: 2, 4: 4, 6: 10, 7: 1 })
    own('1', 'normal', 1)
    own('1', 'reverse', 1)
    own('2', 'holo', 1)
    // Another printing than the one in the deck.
    own('5', 'normal', 4)
    expect(summary(id)).toEqual([
      ['Pikachu', 4, 3, 1],
      ['Pikachu', 2, 0, 2],
      ['Poké Ball', 4, 4, 0],
      ['Jet Energy', 1, 0, 1],
    ])
    expect(collection.getNeeds(id)).toMatchObject({
      missing: 4,
      basicEnergy: 10,
      // The user has both copies of printing 1, so the missing one is printing 2.
      text: `Pokémon: 2
1 Pikachu MID 2
2 Pikachu MID 3

Energy: 1
1 Jet Energy MID 7

Total Cards: 4`,
    })
  })

  it('never counts spare copies of one card for another', () => {
    const id = deck('Deck', { 1: 1, 3: 1 })
    own('1', 'normal', 4)
    expect(summary(id)).toEqual([
      ['Pikachu', 1, 4, 0],
      ['Pikachu', 1, 0, 1],
    ])
  })

  it('names as many missing printings as there are missing copies', () => {
    const id = deck('Deck', { 1: 2, 2: 2 })
    const printings = () =>
      collection.getNeeds(id)!.cards[0]!.printings.map(({ missing }) => missing)
    expect(printings()).toEqual([2, 2])
    own('1', 'normal', 3)
    expect(printings()).toEqual([0, 1])
    own('1', 'normal', 1)
    expect(printings()).toEqual([0, 0])
  })

  it('counts copies for every deck, and says when they are not enough for all', () => {
    const first = deck('First', { 1: 3, 4: 1 })
    const second = deck('Second', { 2: 2 })
    own('1', 'normal', 4)
    own('4', 'normal', 1)
    expect(summary(first)).toEqual([
      ['Pikachu', 3, 4, 0],
      ['Poké Ball', 1, 1, 0],
    ])
    expect(summary(second)).toEqual([['Pikachu', 2, 4, 0]])
    expect(collection.getNeeds(first)!.cards).toMatchObject([
      { shared: true, otherDecks: [{ name: 'Second', count: 2 }] },
      { shared: false, otherDecks: [] },
    ])
    own('2', 'holo', 1)
    expect(collection.getNeeds(first)!.cards[0]).toMatchObject({
      shared: false,
      otherDecks: [{ name: 'Second', count: 2 }],
    })
  })

  it('counts only the same printing of a card that left the card data', () => {
    const id = deck('Deck', { 1: 3, 6: 2 })
    own('1', 'normal', 1)
    own('2', 'holo', 4)
    expect(summary(id)).toEqual([['Pikachu', 3, 5, 0]])
    save(CARDS.filter(({ number }) => number !== '1' && number !== '6'))
    expect(summary(id)).toEqual([['Pikachu', 3, 1, 2]])
    expect(collection.getNeeds(id)).toMatchObject({
      cards: [{ notStored: true }],
      basicEnergy: 2,
      missing: 2,
      text: 'Total Cards: 0',
    })
  })

  it('counts a printing that the format refuses only as itself', () => {
    const refused = { ...trainer('9', 'Poké Ball'), id: 'mfb-9', setId: 'mfb' }
    save([...CARDS, refused], [SET, { ...SET, id: 'mfb', liveCode: 'MFB' }])
    collection.change('mfb-9', 'normal', 2)
    const legal = deck('Legal', { 4: 1 })
    expect(summary(legal)).toEqual([['Poké Ball', 1, 0, 1]])

    const mixed = decks.importCards('Mixed', [
      { id: 'mfb-9', count: 1 },
      { id: 'mid-4', count: 1 },
    ])
    expect(summary(mixed)).toEqual([['Poké Ball', 2, 1, 1]])
    expect(collection.getNeeds(mixed)!.text).toContain('1 Poké Ball MID 4')
    // Any other printing can stand in for the refused one. Marks alone never refuse a printing.
    own('5', 'normal', 2)
    expect(summary(legal)).toEqual([['Poké Ball', 1, 2, 0]])
    expect(summary(mixed)).toEqual([['Poké Ball', 2, 3, 0]])
    expect(collection.getNeeds(mixed)!.cards[0]).toMatchObject({ shared: false })
    own('5', 'normal', -1)
    expect(collection.getNeeds(mixed)!.cards[0]).toMatchObject({ missing: 0, shared: true })
  })

  it('warns when another card has the set code and number of a missing one', () => {
    const twin = { ...card('1', 'Raichu'), id: 'twin-1', setId: 'twin' }
    save([...CARDS, twin], [SET, { ...SET, id: 'twin' }])
    const id = deck('Deck', { 1: 1, 3: 1 })
    expect(collection.getNeeds(id)!.warnings).toEqual([
      expect.stringMatching(/same set code and number.*: Pikachu MID 1\.$/),
    ])
    own('1', 'normal', 1)
    expect(collection.getNeeds(id)!.warnings).toEqual([])
  })

  it('has nothing for an empty or deleted deck', () => {
    const id = deck('Deck', { 1: 1 })
    decks.changeCard(id, 'mid-1', -1)
    expect(collection.getNeeds(id)).toMatchObject({ cards: [], missing: 0, basicEnergy: 0 })
    decks.remove(id)
    expect(collection.getNeeds(id)).toBeNull()
  })
})
