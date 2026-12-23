import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCardBrowser } from '../../src/main/cards/browse'
import { getFilterOptions } from '../../src/main/db/browseQueries'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { getFormat } from '../../src/main/formats'
import type { UpdateSummary } from '../../src/shared/api'
import { countFilters, EMPTY_QUERY, NO_VALUE, type CardQuery } from '../../src/shared/browse'
import type { Card, CardSet } from '../../src/shared/cards'

const set = (id: string, releaseDate: string | null): CardSet => ({
  id,
  name: `Set ${id}`,
  seriesId: 'sv',
  seriesName: 'S&V',
  liveCode: id.toUpperCase(),
  releaseDate,
  legalFrom: null,
  logo: null,
  symbol: null,
})

const card = (id: string, changes: Partial<Card> = {}): Card => ({
  id,
  setId: id.split('-')[0]!,
  number: id.split('-')[1]!,
  name: 'Pikachu',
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
  weaknesses: [{ type: 'Fighting', value: '×2' }],
  resistances: [],
  tags: [],
  variants: [],
  ...changes,
})

const other = { hp: null, stage: null, retreat: null, types: [], weaknesses: [] }
const trainer = (id: string, changes: Partial<Card>) =>
  card(id, { category: 'Trainer', ...other, ...changes })
const energy = (id: string, changes: Partial<Card>) =>
  card(id, { category: 'Energy', ...other, ...changes })

const SETS = [
  set('old', '2023-03-31'),
  set('mid', '2024-03-22'),
  set('new', '2026-12-18'),
  set('tba', null),
]
const CARDS = [
  card('mid-10'),
  card('mid-2', {
    name: 'Flabébé',
    hp: 30,
    types: ['Psychic'],
    weaknesses: [{ type: 'Metal', value: '×2' }],
    retreat: 0,
  }),
  card('mid-B', {
    name: 'Raichu ex',
    hp: 260,
    stage: 'Stage 1',
    retreat: 2,
    rarity: 'Double rare',
    tags: ['ex', 'Rule Box', 'Tera'],
    abilities: [{ name: 'Static Field', type: 'Ability', effect: 'Prevent all damage.' }],
    attacks: [
      { name: 'Thunder', cost: [], damage: 200, damageSymbol: null, effect: 'Discard 2 {R}.' },
    ],
  }),
  card('old-1', { mark: 'G', hp: 70 }),
  card('new-1', { mark: 'J', hp: 80, types: ['Fire'] }),
  card('tba-1', { mark: 'J', hp: 90 }),
  trainer('mid-3', { name: "Boss's Orders", trainerType: 'Supporter', effect: 'Find Pikachu.' }),
  trainer('mid-4', { name: 'Poké Ball', trainerType: 'Item' }),
  trainer('old-2', { name: 'Mystery', mark: null }),
  energy('old-3', {
    name: 'Basic Fire Energy',
    energyType: 'Basic',
    types: ['Fire'],
    mark: null,
    rarity: null,
  }),
  energy('mid-5', { name: 'Jet Energy', energyType: 'Special' }),
]

let folder: string
let databases: Databases
let date: string
let browser: ReturnType<typeof createCardBrowser>

const save = (cards: Card[]) =>
  saveCards(databases.cards, { sets: SETS, cards }, {} as UpdateSummary)

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-browse-'))
  databases = openDatabases(folder)
  save(CARDS)
  date = '2026-12-22'
  browser = createCardBrowser(
    databases.cards,
    () => getFormat('standard'),
    () => date,
  )
})

afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

const ids = (query: Partial<CardQuery>) =>
  browser.search({ ...EMPTY_QUERY, ...query }).map((found) => found.id)
const sorted = (query: Partial<CardQuery>) => ids(query).sort()

describe('searching cards', () => {
  it('returns every card when nothing is asked', () => {
    expect(ids({})).toHaveLength(CARDS.length)
    expect(browser.search({ ...EMPTY_QUERY, text: 'flab' })).toEqual([
      {
        id: 'mid-2',
        name: 'Flabébé',
        kind: 'Pokemon',
        setName: 'Set mid',
        setCode: 'MID',
        number: '2',
        mark: 'H',
        rarity: 'Common',
        legality: { status: 'legal', reason: 'Regulation mark H is legal' },
      },
    ])
  })

  it('matches the start of words in names, without accents', () => {
    expect(ids({ text: 'flabe' })).toEqual(['mid-2'])
    expect(ids({ text: 'orders boss' })).toEqual(['mid-3'])
    expect(ids({ text: "boss's ord" })).toEqual(['mid-3'])
    expect(ids({ text: 'labe' })).toEqual([])
    expect(ids({ text: 'thunder' })).toEqual([])
  })

  it('searches attacks, Abilities and effects when asked', () => {
    for (const text of ['thunder', 'static fi', 'prevent', 'discard fire', 'raichu prevent']) {
      expect(ids({ text, searchCardText: true })).toEqual(['mid-B'])
    }
    expect(ids({ text: 'pikachu', searchCardText: true })).toContain('mid-3')
    expect(ids({ text: 'pikachu' })).not.toContain('mid-3')
  })

  it('treats search syntax as plain text', () => {
    for (const searchCardText of [true, false]) {
      for (const text of ['flabebe" OR "x', 'effects : x', 'NOT flabebe', 'NEAR(a b)']) {
        expect(ids({ text, searchCardText })).toEqual([])
      }
      // Nothing to search for yet.
      for (const text of ['', ' ', '"', '*', '(']) {
        expect(ids({ text, searchCardText })).toHaveLength(CARDS.length)
      }
    }
  })
})

describe('filtering cards', () => {
  it.each<[Partial<CardQuery>, string[]]>([
    [{ sets: ['old'] }, ['old-1', 'old-2', 'old-3']],
    [{ kinds: ['Supporter', 'Special Energy'] }, ['mid-3', 'mid-5']],
    [{ kinds: ['Basic Energy', 'Trainer'] }, ['old-2', 'old-3']],
    [{ types: ['Fire'] }, ['new-1', 'old-3']],
    [{ stages: ['Stage 1'] }, ['mid-B']],
    [{ marks: ['G', NO_VALUE] }, ['old-1', 'old-2', 'old-3']],
    [{ rarities: ['Double rare', NO_VALUE] }, ['mid-B', 'old-3']],
    [{ weaknesses: ['Metal'] }, ['mid-2']],
    [{ tags: ['ex', 'Tera'] }, ['mid-B']],
    [{ retreats: [0, 2] }, ['mid-2', 'mid-B']],
    [{ hpMin: 80 }, ['mid-B', 'new-1', 'tba-1']],
    [{ hpMax: 60 }, ['mid-10', 'mid-2']],
    [{ hpMin: 70, hpMax: 80 }, ['new-1', 'old-1']],
    [{ sets: ["x' OR 1=1 --"] }, []],
  ])('%j', (query, expected) => {
    expect(sorted(query)).toEqual(expected)
  })

  it('needs every filter to match', () => {
    expect(sorted({ types: ['Fire'], kinds: ['Pokemon'] })).toEqual(['new-1'])
    expect(sorted({ text: 'pika', marks: ['H', 'G'], hpMin: 70 })).toEqual(['old-1'])
    expect(sorted({ text: 'pika', marks: ['H'], hpMin: 70 })).toEqual([])
  })

  it('filters by legality on the current date', () => {
    expect(sorted({ legality: ['not-yet-legal'] })).toEqual(['new-1'])
    expect(sorted({ legality: ['not-legal'] })).toEqual(['old-1', 'old-2', 'tba-1'])
    expect(sorted({ legality: ['legal'], text: 'pika' })).toEqual(['mid-10'])
    date = '2027-01-01'
    expect(sorted({ legality: ['legal'], text: 'pika' })).toEqual(['mid-10', 'new-1'])
  })

  it('uses new legality after an update', () => {
    expect(sorted({ legality: ['not-legal'], sets: ['old'] })).toEqual(['old-1', 'old-2'])
    save(CARDS.map((item) => (item.id === 'old-1' ? { ...item, mark: 'I' } : item)))
    expect(sorted({ legality: ['not-legal'], sets: ['old'] })).toEqual(['old-2'])
  })
})

describe('browsing by Pokémon and set', () => {
  it('counts the cards of each Pokémon and set', () => {
    const { pokemon, sets } = browser.getCatalog()
    expect(pokemon).toEqual([
      { name: 'Flabébé', cards: 1 },
      { name: 'Pikachu', cards: 4 },
      { name: 'Raichu', cards: 1 },
    ])
    expect(sets.map(({ id, cards }) => [id, cards])).toEqual([
      ['new', 1],
      ['mid', 6],
      ['old', 3],
      ['tba', 1],
    ])
    expect(sets[1]).toMatchObject({ liveCode: 'MID', seriesName: 'S&V', releaseDate: '2024-03-22' })
  })

  it('combines a Pokémon with other filters', () => {
    expect(sorted({ pokemon: 'Raichu' })).toEqual(['mid-B'])
    expect(sorted({ pokemon: 'Pikachu', marks: ['J'] })).toEqual(['new-1', 'tba-1'])
    expect(sorted({ pokemon: 'Pika' })).toEqual([])
  })
})

describe('card details', () => {
  const found = (cards: { id: string }[]) => cards.map((item) => item.id)

  it('returns the card exactly as it was saved', () => {
    for (const saved of CARDS) {
      const details = browser.getDetails(saved.id)!
      expect(details.card).toEqual({ ...saved, tags: [...saved.tags].sort() })
      expect(details.set).toEqual(SETS.find((item) => item.id === saved.setId))
    }
    expect(browser.getDetails('mid-99')).toBeNull()
  })

  it('separates the printings of a card from other cards with the same name', () => {
    const attacks = [
      { name: 'Zap', cost: ['Lightning'], damage: 10, damageSymbol: '+', effect: null },
    ]
    save([
      card('old-1', { mark: 'G', attacks }),
      card('mid-1', { attacks }),
      card('new-1', { attacks, rarity: 'Rare' }),
      card('mid-2', { hp: 70 }),
      trainer('old-5', { name: 'Poké Ball', effect: 'Flip a coin.' }),
      trainer('mid-5', { name: 'Poké Ball', effect: 'New wording.' }),
    ])
    const details = browser.getDetails('old-1')!
    expect(details.card.attacks).toEqual(attacks)
    expect(details.legality.reason).toContain('reprint')
    expect(found(details.printings)).toEqual(['new-1', 'mid-1', 'old-1'])
    expect(found(details.sameName)).toEqual(['mid-2'])
    expect(details.printings[1]!.legality.status).toBe('legal')
    expect(found(browser.getDetails('old-5')!.printings)).toEqual(['mid-5', 'old-5'])
  })

  it('tells a deck the stage, tags and whether there are other printings', () => {
    save([
      card('old-1', { mark: 'G' }),
      card('mid-1'),
      card('mid-2', { hp: 70, stage: 'Stage 1' }),
      trainer('mid-3', { name: 'Prime Catcher', trainerType: 'Item', tags: ['ACE SPEC'] }),
    ])
    const facts = browser
      .listForDeck(['old-1', 'mid-2', 'mid-3', 'mid-99'])
      .map(({ id, kind, stage, tags, hasOtherPrintings }) => [
        id,
        kind,
        stage,
        tags,
        hasOtherPrintings,
      ])
    expect(facts).toEqual([
      ['mid-2', 'Pokemon', 'Stage 1', [], false],
      ['mid-3', 'Item', null, ['ACE SPEC'], false],
      ['old-1', 'Pokemon', 'Basic', [], true],
    ])
  })

  it('tells a deck what its cards evolve from and which Energy types their attacks need', () => {
    const attack = (...cost: string[]) => ({
      name: cost.join(),
      cost,
      damage: 10,
      damageSymbol: null,
      effect: null,
    })
    save([
      card('mid-1', { name: 'Charmander' }),
      card('mid-2', { name: 'Charmeleon', stage: 'Stage 1', evolvesFrom: 'Charmander' }),
      card('mid-3', {
        name: 'Charizard ex',
        stage: 'Stage 2',
        evolvesFrom: 'Charmeleon',
        attacks: [attack('Fire', 'Fire', 'Colorless'), attack('Fire'), attack('Darkness')],
      }),
      card('mid-4', { name: 'Snorlax', attacks: [attack('Colorless'), attack()] }),
    ])
    const facts = browser
      .listForDeck(['mid-1', 'mid-3', 'mid-4'])
      .map(({ id, evolvesFrom, attackTypes }) => [id, evolvesFrom, attackTypes.sort()])
    expect(facts).toEqual([
      ['mid-1', [], []],
      ['mid-3', [['Charmander'], ['Charmeleon']], ['Darkness', 'Fire']],
      ['mid-4', [], []],
    ])
  })

  it('tells a deck which other cards can start in the Active Spot', () => {
    const ability = (effect: string) => ({
      abilities: [{ name: 'Ability', type: 'Ability', effect }],
    })
    const start =
      'If this Pokémon is in your hand when you are setting up to play, you may put it face down in the Active Spot.'
    save([
      card('mid-1', { name: 'Cinderace', stage: 'Stage 2', ...ability(start) }),
      card('mid-2', { name: 'Raboot', stage: 'Stage 1', ...ability('Draw a card.') }),
      card('mid-3', { name: 'Scorbunny' }),
      trainer('mid-4', {
        name: 'Snorlax Doll',
        trainerType: 'Item',
        effect:
          'If this card is in your hand when you are setting up to play, you may put it face down in the Active Spot or on your Bench as if it were a 120-HP Basic {C} Pokémon.',
      }),
      trainer('mid-5', {
        name: 'Salvatore',
        trainerType: 'Supporter',
        effect: 'You can use this card on a Pokémon you put down when you were setting up to play.',
      }),
    ])
    const facts = browser.listForDeck(['mid-1', 'mid-2', 'mid-3', 'mid-4', 'mid-5'])
    expect(facts.map(({ id, canStart }) => [id, canStart])).toEqual([
      ['mid-1', true],
      ['mid-2', false],
      ['mid-3', false],
      ['mid-4', true],
      ['mid-5', false],
    ])
  })

  it('does not mix up ex and the older EX, which are different names', () => {
    save([
      card('mid-1', { name: 'Genesect ex' }),
      card('mid-2', { name: 'Genesect ex', hp: 70 }),
      card('old-1', { name: 'Genesect EX' }),
      card('old-2', { name: 'Genesect-EX', hp: 70 }),
    ])
    expect(found(browser.getDetails('mid-1')!.sameName)).toEqual(['mid-2'])
    expect(found(browser.getDetails('old-1')!.sameName)).toEqual(['old-2'])
  })

  it('shows the newest legal printing for each evolution', () => {
    save([
      card('old-1', { mark: 'G' }),
      card('mid-1'),
      card('new-1', { mark: 'J', hp: 80 }),
      card('mid-3', { name: 'Raichu', stage: 'Stage 1', evolvesFrom: 'Pikachu', hp: 120 }),
      card('mid-4', { name: 'Mew VMAX', stage: 'VMAX', evolvesFrom: 'Mew V' }),
    ])
    const line = (id: string) =>
      browser
        .getDetails(id)!
        .evolution.map((step) => step.map(({ name, card }) => [name, card?.id ?? null]))
    // new-1 is newer, but not legal yet.
    expect(line('mid-3')).toEqual([[['Pikachu', 'mid-1']], [['Raichu', null]]])
    expect(line('old-1')).toEqual([[['Pikachu', null]], [['Raichu', 'mid-3']]])
    expect(line('mid-4')).toEqual([[['Mew V', null]], [['Mew VMAX', null]]])

    // Without a legal one, a card with a picture is the better example.
    save([
      card('old-1', { mark: 'G', image: 'https://example.test/1' }),
      card('mid-1', { mark: null }),
      card('mid-3', { name: 'Raichu', stage: 'Stage 1', evolvesFrom: 'Pikachu' }),
    ])
    expect(line('mid-3')[0]).toEqual([['Pikachu', 'old-1']])
  })
})

describe('showing each card once', () => {
  /** [the printing shown, all stored printings] of every card. */
  const groups = (query: Partial<CardQuery> = {}) =>
    browser
      .searchGroups({ ...EMPTY_QUERY, ...query })
      .cards.map(({ id, printings }) => [id, [...printings].sort()])

  it('shows the first printing, and counts those that match', () => {
    save([
      card('mid-1'),
      card('mid-20', { rarity: 'Ultra Rare' }),
      card('mid-30', { rarity: 'Secret Rare' }),
      card('mid-2', { name: 'Eevee' }),
    ])
    const all = ['mid-1', 'mid-20', 'mid-30']
    expect(groups()).toEqual([
      ['mid-1', all],
      ['mid-2', ['mid-2']],
    ])
    expect(browser.searchGroups(EMPTY_QUERY).matching).toBe(4)

    // Filters look at printings, but the card still knows all of them.
    const rare = { rarities: ['Ultra Rare', 'Secret Rare'] }
    expect(groups(rare)).toEqual([['mid-20', all]])
    expect(browser.searchGroups({ ...EMPTY_QUERY, ...rare }).matching).toBe(2)
    expect(browser.searchGroups({ ...EMPTY_QUERY, text: 'mew' })).toEqual({
      cards: [],
      matching: 0,
    })
    // Other searches still get every printing.
    expect(ids({})).toHaveLength(4)
    expect(browser.listPrintings()).toHaveLength(4)
  })

  it('puts a reprint in another set where its shown printing is', () => {
    date = '2027-01-01'
    save([card('old-1', { mark: 'G' }), card('mid-5', { name: 'Eevee' }), card('new-1')])
    const both = ['new-1', 'old-1']
    expect(groups()).toEqual([
      ['new-1', both],
      ['mid-5', ['mid-5']],
    ])
    expect(groups({ sort: 'oldest' })[0]).toEqual(['old-1', both])
    expect(groups({ sets: ['old'] })).toEqual([['old-1', both]])
  })

  it('shows an ordinary printing in the place of a newer rare one', () => {
    date = '2027-01-01'
    save([
      card('new-1', { rarity: 'Ultra Rare' }),
      card('mid-5', { name: 'Eevee' }),
      card('mid-7', { rarity: 'Promo' }),
      card('mid-8', { rarity: 'Uncommon' }),
      card('mid-9'),
    ])
    const all = ['mid-7', 'mid-8', 'mid-9', 'new-1']
    expect(groups()).toEqual([
      ['mid-8', all],
      ['mid-5', ['mid-5']],
    ])
    // Only among the printings that match.
    expect(groups({ rarities: ['Ultra Rare'] })).toEqual([['new-1', all]])
    expect(groups({ rarities: ['Ultra Rare', 'Promo'] })).toEqual([['mid-7', all]])

    // An ordinary one that is not legal does not replace a legal one.
    save([card('new-1', { rarity: 'Ultra Rare' }), card('tba-1')])
    expect(groups()).toEqual([['new-1', ['new-1', 'tba-1']]])
  })

  it('keeps different Pokémon with one name apart', () => {
    save([card('mid-1'), card('mid-2', { hp: 70 }), card('mid-3')])
    expect(groups()).toEqual([
      ['mid-1', ['mid-1', 'mid-3']],
      ['mid-2', ['mid-2']],
    ])
  })

  it('shows a legal printing when the first one is not legal', () => {
    // The reprint is not released yet, so the older one is shown, in its own place.
    date = '2026-12-01'
    save([card('new-1'), card('mid-5', { name: 'Eevee' }), card('mid-9')])
    expect(groups()).toEqual([
      ['mid-5', ['mid-5']],
      ['mid-9', ['mid-9', 'new-1']],
    ])
    // Without a legal one, the first.
    save([card('mid-1', { mark: 'G' }), card('old-1', { mark: 'G' })])
    expect(groups()).toEqual([['mid-1', ['mid-1', 'old-1']]])
  })
})

describe('sorting cards', () => {
  it('puts numbers in order and unknown dates last', () => {
    const mid = ['mid-2', 'mid-3', 'mid-4', 'mid-5', 'mid-10', 'mid-B']
    const old = ['old-1', 'old-2', 'old-3']
    expect(ids({})).toEqual(['new-1', ...mid, ...old, 'tba-1'])
    expect(ids({ sort: 'oldest' })).toEqual([...old, ...mid, 'new-1', 'tba-1'])
  })

  it('sorts by name, then newest', () => {
    const kinds = ['Pokemon']
    expect(ids({ sort: 'name', kinds })).toEqual([
      'mid-2',
      'new-1',
      'mid-10',
      'old-1',
      'tba-1',
      'mid-B',
    ])
  })

  it('sorts by HP, with cards without HP last', () => {
    expect(ids({ sort: 'hp-high' }).slice(0, 3)).toEqual(['mid-B', 'tba-1', 'new-1'])
    expect(ids({ sort: 'hp-low' }).slice(0, 3)).toEqual(['mid-2', 'mid-10', 'old-1'])
  })
})

describe('filter options', () => {
  it('lists the values of the stored cards in a useful order', () => {
    expect(getFilterOptions(databases.cards)).toEqual({
      sets: ['new', 'mid', 'old', 'tba'].map((id) => ({ id, name: `Set ${id}` })),
      kinds: ['Pokemon', 'Item', 'Supporter', 'Basic Energy', 'Special Energy', 'Trainer'],
      types: ['Fire', 'Lightning', 'Psychic'],
      stages: ['Basic', 'Stage 1'],
      marks: [NO_VALUE, 'G', 'H', 'J'],
      rarities: [NO_VALUE, 'Common', 'Double rare'],
      weaknesses: ['Fighting', 'Metal'],
      tags: ['Rule Box', 'Tera', 'ex'],
      retreats: [0, 1, 2],
      hp: [30, 60, 70, 80, 90, 260],
    })
  })
})

describe('countFilters', () => {
  it('counts each used filter once, and HP as one', () => {
    expect(countFilters(EMPTY_QUERY)).toBe(0)
    const searched: CardQuery = { ...EMPTY_QUERY, text: 'pika', sort: 'name' }
    expect(countFilters(searched)).toBe(0)
    expect(
      countFilters({
        ...EMPTY_QUERY,
        sets: ['sv05', 'sv06'],
        retreats: [0],
        hpMin: 50,
        hpMax: 90,
        pokemon: 'Pikachu',
      }),
    ).toBe(4)
  })
})
