import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { periodOn } from '../../src/core/legality'
import {
  addRuleChanges,
  compareDecks,
  findLostCards,
  findRotationWarnings,
  type DeckSnapshot,
} from '../../src/core/rotation'
import { createCardBrowser } from '../../src/main/cards/browse'
import { getCardVersions } from '../../src/main/db/cardQueries'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { createDeck } from '../../src/main/db/decks'
import { createDeckStore } from '../../src/main/decks'
import { createFormatRules } from '../../src/main/formatRules'
import type { UpdateSummary } from '../../src/shared/api'
import type { Card } from '../../src/shared/cards'
import type { DeckCard } from '../../src/shared/decks'
import type { Format, Legality } from '../../src/shared/legality'

const FORMAT: Format = {
  id: 'standard',
  name: 'Standard',
  periods: [
    { from: '2025-04-11', marks: ['G', 'H', 'I'], banned: [] },
    { from: '2026-04-10', marks: ['H', 'I', 'J'], banned: ['old-9'] },
  ],
  basicEnergyAlwaysLegal: true,
  reprintsLegal: true,
  setLegalFriday: 2,
  excludedSets: [],
}
const APRIL = { from: '2027-04-10', marks: ['I', 'J'] }

const result = (status: Legality['status']): Legality => ({ status, reason: status })
const deckCard = (id: string, status: Legality['status'], changes: Partial<DeckCard> = {}) => ({
  id,
  name: id,
  kind: 'Item',
  setName: 'Set',
  setCode: 'SET',
  number: '1',
  mark: 'H',
  legality: result(status),
  stage: null,
  tags: [],
  evolvesFrom: [],
  attackTypes: [],
  canStart: false,
  hasOtherPrintings: false,
  rarity: null,
  count: 1,
  missing: false,
  ...changes,
})

describe('rule changes', () => {
  it('adds a period in order and keeps the bans in force', () => {
    const { periods } = addRuleChanges(FORMAT, [APRIL, { from: '2025-06-01', marks: ['I'] }])
    expect(periods.map(({ from }) => from)).toEqual([
      '2025-04-11',
      '2025-06-01',
      '2026-04-10',
      '2027-04-10',
    ])
    expect(periods[1]!.banned).toEqual([])
    expect(periods[3]).toEqual({ ...APRIL, banned: ['old-9'] })
  })

  it('replaces the period of the same date', () => {
    const { periods } = addRuleChanges(FORMAT, [{ from: '2026-04-10', marks: ['J'] }])
    expect(periods).toHaveLength(2)
    expect(periodOn({ periods }, '2026-12-22')).toMatchObject({ marks: ['J'], banned: ['old-9'] })
  })
})

describe('cards lost by a rule change', () => {
  it('leaves out cards that were not legal before, or are missing', () => {
    const cards = [
      deckCard('lost', 'legal'),
      deckCard('waiting', 'not-yet-legal'),
      deckCard('refused', 'not-legal'),
      deckCard('gone', 'legal', { missing: true }),
      deckCard('unknown', 'legal'),
    ]
    const check = (id: string) => (id === 'unknown' ? undefined : result('not-legal'))
    expect(findLostCards(cards, check).map(({ id }) => id)).toEqual(['lost', 'waiting'])
    expect(findLostCards(cards, () => result('not-yet-legal')).map(({ id }) => id)).toEqual([
      'lost',
      'unknown',
    ])
  })

  it('lists a card once, at the first change that takes it', () => {
    const cards = [deckCard('a', 'legal'), deckCard('b', 'legal'), deckCard('c', 'legal')]
    const legalOnly =
      (...legal: string[]) =>
      (id: string) =>
        result(legal.includes(id) ? 'legal' : 'not-legal')
    expect(
      findRotationWarnings(cards, [
        { from: '2027-01-01', check: legalOnly('a', 'b', 'c') },
        { from: '2027-04-10', check: legalOnly('b', 'c') },
        { from: '2028-04-10', check: legalOnly('c') },
      ]),
    ).toEqual([
      { from: '2027-04-10', cards: ['a SET 1'] },
      { from: '2028-04-10', cards: ['b SET 1'] },
    ])
  })
})

describe('decks changed by a card update', () => {
  const deck = (...cards: DeckSnapshot['cards']): DeckSnapshot => ({ id: 1, name: 'Deck', cards })
  const at = (hash: string, card: DeckCard) => ({ ...card, hash })

  it('says what happened to each card', () => {
    const before = deck(
      at('1', deckCard('same', 'legal')),
      at('1', deckCard('text', 'legal')),
      at('1', deckCard('mark', 'legal')),
      at('1', deckCard('gone', 'legal')),
    )
    const after = deck(
      at('1', deckCard('same', 'legal')),
      at('2', deckCard('text', 'legal')),
      at('2', deckCard('mark', 'not-legal')),
      at('1', deckCard('gone', 'not-legal', { missing: true })),
      // Added to the deck during the update.
      at('1', deckCard('added', 'legal')),
    )
    expect(compareDecks([before], [after])).toEqual([
      {
        id: 1,
        name: 'Deck',
        changes: [
          'text SET 1 has new details',
          'mark SET 1 is no longer legal',
          'gone SET 1 is no longer in the card data',
        ],
      },
    ])
    expect(compareDecks([before], [before])).toEqual([])
    expect(compareDecks([], [after])).toEqual([])
  })
})

describe('saved rule changes', () => {
  const card = (id: string, changes: Partial<Card>): Card => ({
    id,
    setId: 'old',
    number: id.split('-')[1]!,
    name: 'Item',
    category: 'Trainer',
    hp: null,
    stage: null,
    evolvesFrom: null,
    retreat: null,
    mark: 'H',
    rarity: null,
    artist: null,
    trainerType: 'Item',
    energyType: null,
    effect: null,
    image: null,
    types: [],
    attacks: [],
    abilities: [],
    weaknesses: [],
    resistances: [],
    tags: [],
    variants: [],
    ...changes,
  })
  const CARDS = [
    card('old-1', { name: 'Leaves' }),
    card('old-2', { name: 'Stays', mark: 'I' }),
    card('old-3', { name: 'Reprinted' }),
    card('old-4', { name: 'Reprinted', mark: 'J' }),
    card('old-5', { name: 'Older', mark: 'G' }),
    card('new-1', { name: 'Newer', mark: 'J', setId: 'new' }),
  ]

  let folder: string
  let databases: Databases
  let date: string

  const open = (format = FORMAT) => {
    const rules = createFormatRules(databases.user, format, () => date)
    const browser = createCardBrowser(databases.cards, rules.getFormat, () => date)
    const decks = createDeckStore(databases.user, browser.listForDeck, browser.getComingRules)
    return { rules, browser, decks }
  }
  const legalityProblems = (decks: ReturnType<typeof open>['decks'], id: number) =>
    decks.get(id)!.problems.filter(({ rule }) => rule === 'legality')

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'deck-builder-rotation-'))
    databases = openDatabases(folder)
    const set = {
      id: 'old',
      name: 'Old',
      seriesId: 'sv',
      seriesName: 'S&V',
      liveCode: 'OLD',
      releaseDate: '2024-01-01',
      legalFrom: null,
      logo: null,
      symbol: null,
    }
    const newSet = { ...set, id: 'new', name: 'New', liveCode: 'NEW', releaseDate: '2026-08-07' }
    saveCards(databases.cards, { sets: [set, newSet], cards: CARDS }, {} as UpdateSummary)
    date = '2026-12-22'
  })
  afterEach(() => {
    databases.close()
    rmSync(folder, { recursive: true, force: true })
  })

  it('previews without changing anything, then updates every deck when saved', () => {
    const { rules, browser, decks } = open()
    const affected = createDeck(databases.user, 'Affected')
    const safe = createDeck(databases.user, 'Safe')
    for (const id of ['old-1', 'old-2', 'old-3']) decks.changeCard(affected, id, 1)
    decks.changeCard(safe, 'old-2', 1)

    const { format, date: day } = rules.tryChange(APRIL)
    expect(day).toBe(APRIL.from)
    expect(decks.preview(browser.checkWith(format, day))).toEqual([
      { id: affected, name: 'Affected', cards: ['Leaves OLD 1'] },
    ])
    expect(decks.get(affected)!.rotation).toEqual([])

    rules.save(APRIL)
    const warning = [{ from: APRIL.from, cards: ['Leaves OLD 1'] }]
    expect(decks.get(affected)!.rotation).toEqual(warning)
    expect(legalityProblems(decks, affected)).toEqual([])
    const summaries = new Map(decks.list().map((deck) => [deck.id, deck]))
    expect(summaries.get(affected)).toMatchObject({ cards: 3, notLegal: [], rotation: warning })
    expect(summaries.get(safe)).toMatchObject({ notLegal: [], rotation: [] })

    // The day comes.
    date = APRIL.from
    expect(decks.get(affected)!.rotation).toEqual([])
    expect(legalityProblems(decks, affected)).toMatchObject([{ cardIds: ['old-1'] }])
    expect(decks.list().find(({ id }) => id === affected)!.notLegal).toEqual(['Leaves OLD 1'])

    rules.remove(APRIL.from)
    expect(legalityProblems(decks, affected)).toEqual([])
  })

  it('can change what is legal now, and brings the rules of the app back', () => {
    const { rules, decks } = open()
    const id = createDeck(databases.user, 'Deck')
    decks.changeCard(id, 'old-5', 1)
    expect(legalityProblems(decks, id)).toHaveLength(1)
    rules.save({ from: '2026-04-10', marks: ['G'] })
    expect(legalityProblems(decks, id)).toEqual([])
    rules.save({ from: '2026-04-10', marks: ['G', 'H'] })
    expect(rules.describe([]).periods.at(-1)).toMatchObject({ marks: ['G', 'H'], own: true })
    rules.remove('2026-04-10')
    expect(legalityProblems(decks, id)).toHaveLength(1)
    expect(rules.describe([]).periods.at(-1)).toMatchObject({ marks: ['H', 'I', 'J'], own: false })
  })

  it('previews a date in the past with the cards of today', () => {
    const { rules, browser, decks } = open()
    const id = createDeck(databases.user, 'Deck')
    // The set of new-1 was released after the change.
    for (const card of ['old-1', 'new-1']) decks.changeCard(id, card, 1)
    const { format, date: day } = rules.tryChange({ from: '2026-05-01', marks: ['I', 'J'] })
    expect(decks.preview(browser.checkWith(format, day))).toEqual([
      { id, name: 'Deck', cards: ['Leaves OLD 1'] },
    ])
  })

  it('does not blame a card update for a rule change made meanwhile', () => {
    const { rules, browser, decks } = open()
    decks.changeCard(createDeck(databases.user, 'Deck'), 'old-1', 1)
    const format = rules.getFormat()
    const takeSnapshot = () =>
      decks.takeSnapshot(getCardVersions(databases.cards), browser.checkWith(format, date))
    const before = takeSnapshot()
    rules.save({ from: '2026-05-01', marks: ['I', 'J'] })
    expect(decks.list()[0]!.notLegal).toEqual(['Leaves OLD 1'])
    expect(compareDecks(before, takeSnapshot())).toEqual([])
  })

  it('tells when a change overrides official rules', () => {
    const official = (from: string, ...marks: string[]): Format => ({
      ...FORMAT,
      periods: [...FORMAT.periods, { from, marks, banned: [] }],
    })
    const overridden = (format?: Format) =>
      open(format)
        .rules.describe([])
        .periods.find(({ from }) => from === APRIL.from)!.official
    open().rules.save(APRIL)
    // Only a guess, as long as there are no official rules to override.
    expect(overridden()).toBeNull()
    expect(overridden(official('2027-04-09', 'I', 'J', 'K'))).toEqual(['I', 'J', 'K'])
    expect(overridden(official(APRIL.from, 'I', 'J', 'K'))).toEqual(['I', 'J', 'K'])
    expect(overridden(official('2027-04-09', 'J', 'I'))).toBeNull()
    // The official rules start later, so they win from then on.
    expect(overridden(official('2027-04-16', 'I', 'J', 'K'))).toBeNull()

    date = '2027-05-01'
    expect(overridden(official('2027-04-09', 'I', 'J', 'K'))).toEqual(['I', 'J', 'K'])
    expect(overridden(official('2027-04-16', 'I', 'J', 'K'))).toBeNull()
  })

  it('describes the rules, and offers the mark that comes next', () => {
    const { rules } = open()
    rules.save(APRIL)
    const { periods, marks, today } = open().rules.describe(['', 'F', 'H'])
    expect(today).toBe(date)
    expect(periods.map(({ state, own }) => [state, own])).toEqual([
      ['past', false],
      ['current', false],
      ['coming', true],
    ])
    expect(marks).toEqual(['F', 'G', 'H', 'I', 'J', 'K'])
  })
})
