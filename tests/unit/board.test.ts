import { describe, expect, it } from 'vitest'
import { findAttacks, type AttackResult } from '../../src/core/board/attacks'
import { changeBoard, NEW_HISTORY, openHistory, undoBoard } from '../../src/core/board/history'
import {
  addPokemon,
  addToPile,
  applyDamage,
  attach,
  cardsInPlay,
  clearSide,
  detach,
  evolvePokemon,
  findExtraCopies,
  isSameBoard,
  moveToActive,
  moveToBench,
  NEW_BOARD,
  removePokemon,
  setAttackEntry,
  setBenchSize,
  setCounters,
  setDeck,
  setNumber,
  setStadium,
  setTarget,
  setTextEffect,
  setTurn,
  swapSides,
  toggleCondition,
  type Board,
  type BoardCard,
  type SideName,
  type TextEffect,
} from '../../src/core/board/state'
import type { Attack, Card } from '../../src/shared/cards'

const EMPTY: Card = {
  id: '',
  setId: 'set',
  number: '1',
  name: '',
  category: 'Pokemon',
  hp: null,
  stage: null,
  evolvesFrom: null,
  retreat: null,
  mark: 'I',
  rarity: null,
  artist: null,
  trainerType: null,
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
}
const attack = (name: string, damage: string, cost: string[] = [], effect?: string): Attack => ({
  name,
  cost,
  damage: damage ? parseInt(damage) : null,
  damageSymbol: /\D$/.exec(damage)?.[0] ?? null,
  effect: effect ?? null,
})
const card = (name: string, changes: Partial<Card>): Card => ({
  ...EMPTY,
  id: name,
  name,
  ...changes,
})
const pokemon = (name: string, hp: number, type: string, changes: Partial<Card> = {}) =>
  card(name, { hp, types: [type], stage: 'Basic', ...changes })
const trainer = (name: string, trainerType: string, effect: string, changes: Partial<Card> = {}) =>
  card(name, { category: 'Trainer', trainerType, effect, ...changes })

// The texts are those of the real cards. The rules do not recognise the older ones, so the user enters
// what they do. See boardEffects.test.ts for the others.
const CARDS = [
  pokemon('Charmander', 70, 'Fire', {
    attacks: [
      attack('Ember', '60', ['Fire', 'Colorless']),
      attack('Flare', '30×', ['Fire'], 'Flip 3 coins. This attack does 30 damage for each heads.'),
      attack('Call', '', [], 'Draw a card.'),
      attack(
        'Seek',
        '30×',
        [],
        'Discard the top card of your deck, and if that card is a Supporter card, use the effect of that card as the effect of this attack.',
      ),
      attack('Snipe', '60', [], "This attack does 60 damage to 1 of your opponent's Pokémon."),
    ],
  }),
  pokemon('Tangela', 210, 'Grass', {
    weaknesses: [{ type: 'Fire', value: '×2' }],
    resistances: [{ type: 'Fire', value: '-30' }],
    attacks: [attack('Vine', '40')],
  }),
  pokemon('Dragapult ex', 320, 'Dragon', { tags: ['Tera'] }),
  pokemon('Meganium', 160, 'Grass', {
    abilities: [{ name: 'Wild Growth', type: 'Ability', effect: 'Each Basic {G} Energy …' }],
  }),
  trainer(
    'Choice Belt',
    'Tool',
    "The attacks of the Pokémon this card is attached to do 30 more damage to your opponent's Active Pokémon V (before applying Weakness and Resistance).",
  ),
  trainer(
    'Core Memory',
    'Tool',
    'The Mega Zygarde ex this card is attached to can use the attack on this card.',
    { attacks: [attack('Geobuster', '350')] },
  ),
  trainer(
    'Practice Studio',
    'Stadium',
    "The attacks of Stage 1 Pokémon (both yours and your opponent's) do 10 more damage to the opponent's Active Pokémon (before applying Weakness and Resistance).",
  ),
  trainer(
    'Antique Dome Fossil',
    'Item',
    "Play this card as if it were a 60-HP Basic {C} Pokémon. This card can't be affected by any Special Conditions and can't retreat.\nAt any time during your turn, you may discard this card from play.",
    { hp: 60 },
  ),
  card('Basic Fire Energy', { category: 'Energy', energyType: 'Basic', types: ['Fire'] }),
  card('Jet Energy', {
    category: 'Energy',
    energyType: 'Special',
    effect: 'As long as this card is attached to a Pokémon, it provides {C} Energy.',
  }),
]
const cards = new Map(CARDS.map((stored) => [stored.id, stored]))
const ref = (name: string): BoardCard => ({ id: name, name, kind: '', setName: 'Set', number: '1' })

const place = (board: Board, side: SideName, spot: 'active' | 'bench', name: string) =>
  addPokemon(board, side, spot, ref(name))
/** Charmander (1) against Tangela (2). */
const DUEL = place(place(NEW_BOARD, 'you', 'active', 'Charmander'), 'opponent', 'active', 'Tangela')

const attacksOf = (board: Board, side: SideName = 'you') => findAttacks(board, side, cards)
const find = (board: Board, name: string, side: SideName = 'you'): AttackResult =>
  attacksOf(board, side).attacks.find(({ attack }) => attack.name === name)!
function outcome(board: Board, name: string, side: SideName = 'you') {
  const found = find(board, name, side).outcome
  if (!found.known) throw new Error(found.problem)
  return found
}
function enter(board: Board, source: string, effect: TextEffect | 'never' | null) {
  const text = attacksOf(board).texts.find((text) => text.source === source)!
  return setTextEffect(board, text, effect)
}

describe('the places', () => {
  it('hold one Active Pokémon and a Bench of 5, unless it is made larger', () => {
    let board = place(DUEL, 'you', 'active', 'Meganium')
    expect(board).toBe(DUEL)
    for (let count = 0; count < 6; count++) board = place(board, 'you', 'bench', 'Meganium')
    expect(board.sides.you.bench).toHaveLength(5)
    board = place(setBenchSize(board, 'you', 8), 'you', 'bench', 'Meganium')
    expect(board.sides.you.bench).toHaveLength(6)
    // Never smaller than what is there, nor larger than any card allows.
    expect(setBenchSize(board, 'you', 5).sides.you.benchSize).toBe(6)
    expect(setBenchSize(board, 'you', 20).sides.you.benchSize).toBe(8)
  })

  it('swap a Benched Pokémon with the Active one, in the same place', () => {
    let board = place(place(DUEL, 'you', 'bench', 'Meganium'), 'you', 'bench', 'Tangela')
    board = setCounters(toggleCondition(board, 1, 'Burned'), 1, 3)
    const { active, bench } = moveToActive(board, 3).sides.you
    expect(active?.card.name).toBe('Meganium')
    expect(bench.map(({ card }) => card.name)).toEqual(['Charmander', 'Tangela'])
    expect(bench[0]).toMatchObject({ counters: 3, conditions: [] })
  })

  it('can be left empty, but not when the Bench is full', () => {
    let board = moveToBench(DUEL, 1)
    expect(board.sides.you).toMatchObject({ active: null, bench: [{ key: 1 }] })
    board = moveToActive(board, 1)
    expect(board.sides.you).toMatchObject({ active: { key: 1 }, bench: [] })
    for (let count = 0; count < 5; count++) board = place(board, 'you', 'bench', 'Tangela')
    expect(moveToBench(board, 1)).toBe(board)
    expect(removePokemon(board, 1).sides.you.active).toBeNull()
    expect(removePokemon(board, 3).sides.you.bench).toHaveLength(4)
  })
})

describe('the markers', () => {
  it('replace the conditions that cannot be together', () => {
    const add = (board: Board, ...names: Parameters<typeof toggleCondition>[2][]) =>
      names.reduce((last, name) => toggleCondition(last, 1, name), board)
    const conditions = (board: Board) => board.sides.you.active!.conditions
    const board = add(DUEL, 'Asleep', 'Burned', 'Poisoned', 'Confused')
    expect(conditions(board)).toEqual(['Poisoned', 'Burned', 'Confused'])
    expect(conditions(add(board, 'Paralyzed'))).toEqual(['Poisoned', 'Burned', 'Paralyzed'])
    expect(conditions(add(board, 'Burned'))).toEqual(['Poisoned', 'Confused'])
  })

  it('count only on the Active Pokémon, and end when it evolves', () => {
    const benched = place(DUEL, 'you', 'bench', 'Meganium')
    expect(toggleCondition(benched, 3, 'Asleep')).toBe(benched)
    let board = setCounters(toggleCondition(DUEL, 1, 'Asleep'), 1, 2)
    board = attach(board, 1, 'energy', ref('Jet Energy'))
    board = evolvePokemon(board, 1, ref('Meganium'))
    expect(board.sides.you.active).toMatchObject({
      key: 1,
      card: { name: 'Meganium' },
      counters: 2,
      conditions: [],
      energy: [{ name: 'Jet Energy' }],
    })
  })

  it('stay within their limits', () => {
    expect(setCounters(DUEL, 1, -1)).toBe(DUEL)
    expect(setCounters(DUEL, 1, 1000).sides.you.active!.counters).toBe(99)
    expect(setNumber(DUEL, 'you', 'prizes', NaN).sides.you.prizes).toBe(0)
  })
})

it('compares the cards of a side with its deck', () => {
  const deck = {
    source: 'deck' as const,
    id: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    name: 'Fire',
    cards: [
      { ...ref('Charmander'), count: 1, earlierStages: [] },
      { ...ref('Basic Fire Energy'), count: 2, earlierStages: [] },
    ],
  }
  let board = attach(DUEL, 1, 'energy', ref('Basic Fire Energy'))
  board = addToPile(board, 'you', 'discard', ref('Basic Fire Energy'))
  expect(findExtraCopies(board.sides.you)).toEqual([])
  board = setDeck(board, 'you', deck)
  expect(findExtraCopies(board.sides.you)).toEqual([])
  board = attach(board, 1, 'energy', ref('Basic Fire Energy'))
  board = addToPile(board, 'you', 'played', ref('Practice Studio'))
  expect(findExtraCopies(board.sides.you)).toMatchObject([
    { card: { name: 'Basic Fire Energy' }, used: 3, inDeck: 2 },
    { card: { name: 'Practice Studio' }, used: 1, inDeck: 0 },
  ])
  // Another printing of a Basic Energy is the same card.
  const reprint = { ...ref('Basic Fire Energy'), id: 'reprint', count: 3, earlierStages: [] }
  const swapped = setDeck(board, 'you', { ...deck, cards: [reprint] })
  expect(findExtraCopies(swapped.sides.you).map(({ card }) => card.name)).toEqual([
    'Charmander',
    'Practice Studio',
  ])
  // The discard pile is not in play.
  expect(cardsInPlay(board).map(({ name }) => name)).toEqual([
    'Tangela',
    'Charmander',
    'Basic Fire Energy',
    'Practice Studio',
  ])
  expect(detach(board, 1, 'energy', 'Basic Fire Energy').sides.you.active!.energy).toHaveLength(1)
  expect(clearSide(board, 'you').sides.you).toMatchObject({ deck, active: null, discard: [] })
})

it('undoes changes, and typing in one field at once', () => {
  const add = (counters: number) => (board: Board) => setCounters(board, 1, counters)
  let history = changeBoard(NEW_HISTORY, () => DUEL)
  history = changeBoard(history, add(1), 'damage')
  history = changeBoard(history, add(12), 'damage')
  history = changeBoard(history, add(13))
  // This changes nothing, so there is nothing to undo.
  history = changeBoard(history, add(13))
  const counters = () => history.board.sides.you.active?.counters
  history = undoBoard(history)
  expect(counters()).toBe(12)
  history = undoBoard(history)
  expect(counters()).toBe(0)
  history = undoBoard(undoBoard(history))
  expect(history.board).toBe(NEW_BOARD)
})

it('starts again with another board, without the changes before it', () => {
  const history = changeBoard(NEW_HISTORY, () => DUEL)
  const opened = openHistory(setCounters(DUEL, 1, 2))
  expect(opened.board).not.toBe(history.board)
  expect(undoBoard(opened)).toBe(opened)
})

it('puts the damage of an attack on the target, and changes nothing else', () => {
  const damaged = setCounters(toggleCondition(DUEL, 2, 'Asleep'), 2, 3)
  const applied = applyDamage(damaged, 2, outcome(damaged, 'Ember').total)
  expect(applied).toEqual(setCounters(damaged, 2, 12))
  // It stays in play without HP, and a Pokémon that is gone takes nothing.
  expect(applyDamage(applied, 2, 350).sides.opponent.active!.counters).toBe(47)
  expect(applyDamage(applied, 9, 90)).toBe(applied)
})

it('swaps the two sides, with what was entered for their attacks', () => {
  let board = place(DUEL, 'opponent', 'bench', 'Tangela')
  board = attach(setTarget(board, 'you', 3), 1, 'tools', ref('Choice Belt'))
  board = setAttackEntry(board, find(board, 'Snipe').key, { baseDamage: '60', complete: true })
  board = enter(board, 'Choice Belt', { kind: 'attacker', amount: '50' })
  board = setNumber(setTurn(board, 'you'), 'you', 'prizes', 2)
  expect(find(board, 'Snipe')).toMatchObject({ notCounted: 0, outcome: { total: 110 } })

  const swapped = swapSides(board)
  expect(swapped.turn).toBe('opponent')
  expect(swapped.sides).toEqual({ you: board.sides.opponent, opponent: board.sides.you })
  const { key } = find(swapped, 'Snipe', 'opponent')
  expect(find(swapped, 'Snipe', 'opponent')).toEqual({ ...find(board, 'Snipe'), key })
  expect(find(swapped, 'Vine').notCounted).toBe(1)
  expect(swapSides(swapped)).toEqual(board)
})

it('compares what two boards hold', () => {
  expect(isSameBoard(DUEL, toggleCondition(DUEL, 1, 'Asleep'))).toBe(false)
  const twice = toggleCondition(toggleCondition(DUEL, 1, 'Asleep'), 1, 'Asleep')
  expect(twice).not.toBe(DUEL)
  expect(isSameBoard(DUEL, twice)).toBe(true)
  // A Pokémon that was removed again leaves nothing to lose.
  const added = addPokemon(NEW_BOARD, 'you', 'active', ref('Tangela'))
  expect(isSameBoard(NEW_BOARD, added)).toBe(false)
  expect(isSameBoard(NEW_BOARD, clearSide(added, 'you'))).toBe(true)
})

describe('the attacks', () => {
  it('count the printed damage, Weakness, Resistance and damage on the target', () => {
    expect(find(DUEL, 'Ember').notCounted).toBe(0)
    expect(outcome(DUEL, 'Ember')).toMatchObject({ total: 90, remainingHp: 210, hits: 3 })
    expect(outcome(setCounters(DUEL, 2, 12), 'Ember')).toMatchObject({ remainingHp: 90, hits: 1 })
    expect(outcome(DUEL, 'Vine', 'opponent')).toMatchObject({ total: 40, hits: 2 })
  })

  it('hit a Benched target without Weakness and Resistance, until it leaves the Bench', () => {
    let board = place(DUEL, 'opponent', 'bench', 'Tangela')
    board = setTarget(board, 'you', 3)
    expect(outcome(board, 'Snipe').total).toBe(60)
    const promoted = moveToActive(board, 3)
    expect(outcome(promoted, 'Snipe').total).toBe(90)
    expect(outcome(removePokemon(board, 3), 'Snipe').total).toBe(90)
    // Back on the Bench, it is not the target again.
    const returned = attacksOf(moveToActive(promoted, 2))
    expect(returned).toMatchObject({ onBench: false, target: { key: 2 } })
    // Another target stays.
    const both = setTarget(place(board, 'you', 'bench', 'Meganium'), 'opponent', 4)
    expect(moveToActive(both, 3).sides.opponent.target).toBe(4)
  })

  it('hit a Benched target only when they have a text', () => {
    const board = setTarget(place(DUEL, 'opponent', 'bench', 'Tangela'), 'you', 3)
    expect(find(board, 'Ember').outcome).toEqual({
      known: false,
      problem: 'This attack can only hit the Active Pokémon.',
    })
    const warnings = (board: Board) => find(board, 'Seek').warnings.join(' ')
    expect(warnings(board)).toContain('only for the Active Pokémon')
    expect(warnings(DUEL)).not.toContain('only for the Active Pokémon')
    const entered = setAttackEntry(board, find(board, 'Seek').key, { baseDamage: '60' })
    expect(warnings(entered)).not.toContain('only for the Active Pokémon')
  })

  it('keep what was entered for one target apart from another', () => {
    const entry = { baseDamage: '60', complete: true }
    const board = setAttackEntry(DUEL, find(DUEL, 'Seek').key, entry)
    expect(find(board, 'Seek')).toMatchObject({ notCounted: 0, entry })
    const empty = { notCounted: 1, entry: { baseDamage: null, complete: false } }
    const evolved = evolvePokemon(board, 2, ref('Dragapult ex'))
    expect(find(evolved, 'Seek')).toMatchObject(empty)
    // The same card on the Bench is another target too.
    const benched = setTarget(place(board, 'opponent', 'bench', 'Tangela'), 'you', 3)
    expect(find(benched, 'Seek')).toMatchObject(empty)
  })

  it('do no damage to a Benched Tera Pokémon', () => {
    let board = setTarget(place(DUEL, 'opponent', 'bench', 'Dragapult ex'), 'you', 3)
    board = setAttackEntry(board, find(board, 'Snipe').key, { ignoresTargetEffects: true })
    expect(outcome(board, 'Snipe')).toMatchObject({ total: 0, hits: null })
  })

  it('ask for damage that depends on the text, and mark it until the text is counted', () => {
    const { key, notCounted, outcome: before } = find(DUEL, 'Seek')
    expect(before).toEqual({ known: false, problem: expect.stringContaining('30×') as string })
    expect(notCounted).toBe(1)
    let board = setAttackEntry(DUEL, key, { baseDamage: '60' })
    expect(find(board, 'Seek')).toMatchObject({ notCounted: 1, outcome: { total: 90 } })
    board = setAttackEntry(board, key, { ignoresWeakness: true, counters: '2', complete: true })
    // 60 − 30, and 2 damage counters.
    expect(find(board, 'Seek')).toMatchObject({ notCounted: 0, outcome: { total: 50 } })
    board = setAttackEntry(board, key, { baseDamage: '65' })
    expect(find(board, 'Seek').outcome.known).toBe(false)
  })

  it('do no damage when the card prints none', () => {
    expect(find(DUEL, 'Call')).toMatchObject({ notCounted: 0, rest: null, outcome: { total: 0 } })
  })

  it('include that of a Tool, and an Item played as a Pokémon', () => {
    let board = place(NEW_BOARD, 'you', 'active', 'Antique Dome Fossil')
    board = place(board, 'opponent', 'active', 'Charmander')
    expect(attacksOf(board)).toMatchObject({ attacks: [], texts: [{ rest: null, counted: null }] })
    expect(attacksOf(board).problem).toContain('no attacks')
    // 60 of 60 HP.
    expect(outcome(board, 'Ember', 'opponent')).toMatchObject({ remainingHp: 60, hits: 1 })
    board = attach(board, 1, 'tools', ref('Core Memory'))
    expect(find(board, 'Geobuster')).toMatchObject({ from: 'Core Memory', notCounted: 0 })
    expect(find(board, 'Geobuster').warnings.join(' ')).toContain('does not give its attack')
    expect(outcome(board, 'Geobuster').total).toBe(350)
  })

  it('say what is missing', () => {
    expect(attacksOf(NEW_BOARD).problem).toBe('There is no Active Pokémon.')
    const alone = place(NEW_BOARD, 'you', 'active', 'Charmander')
    expect(find(alone, 'Ember').outcome).toEqual({ known: false, problem: 'There is no target.' })
    const gone = place(NEW_BOARD, 'you', 'active', 'Missingno')
    expect(attacksOf(gone).problem).toContain('no longer in the card data')
    const target = place(alone, 'opponent', 'active', 'Missingno')
    expect(find(target, 'Ember').outcome.known).toBe(false)
  })

  it('warn when the Pokémon may not be able to attack', () => {
    const warnings = (board: Board) => find(board, 'Ember').warnings.join(' ')
    expect(warnings(DUEL)).toContain('Not enough Energy')
    let board = attach(DUEL, 1, 'energy', ref('Basic Fire Energy'))
    expect(warnings(board)).toContain('Not enough Energy')
    expect(warnings(attach(board, 1, 'energy', ref('Jet Energy')))).toBe('')
    expect(warnings(attach(board, 1, 'energy', ref('Lost Energy')))).toContain('Special Energy')
    board = attach(board, 1, 'energy', ref('Basic Fire Energy'))
    expect(warnings(board)).toBe('')
    expect(warnings(toggleCondition(board, 1, 'Asleep'))).toContain('Asleep')
    expect(warnings(toggleCondition(board, 1, 'Confused'))).toContain('flip a coin')
  })
})

describe('the other texts in play', () => {
  let board = attach(DUEL, 1, 'tools', ref('Choice Belt'))
  board = setStadium(board, ref('Practice Studio'))
  board = attach(board, 1, 'energy', ref('Basic Fire Energy'))

  it('are not counted until the user enters what they do', () => {
    expect(attacksOf(board).texts.map(({ source, place }) => [source, place])).toEqual([
      ['Choice Belt', 'attacker'],
      ['Practice Studio', 'stadium'],
    ])
    expect(find(board, 'Ember')).toMatchObject({ notCounted: 2, outcome: { total: 90 } })
    let entered = enter(board, 'Choice Belt', { kind: 'attacker', amount: '' })
    expect(find(entered, 'Ember').notCounted).toBe(2)
    entered = enter(entered, 'Choice Belt', { kind: 'attacker', amount: '+50' })
    entered = enter(entered, 'Practice Studio', { kind: 'none' })
    // (60 + 50) × 2 − 30.
    expect(find(entered, 'Ember')).toMatchObject({ notCounted: 0, outcome: { total: 190 } })
    // The order does not change.
    expect(attacksOf(entered).texts.map(({ source }) => source)).toEqual([
      'Choice Belt',
      'Practice Studio',
    ])
    expect(find(enter(entered, 'Practice Studio', null), 'Ember').notCounted).toBe(1)
  })

  it('count for one attacker and target, but "never" for all', () => {
    let entered = enter(board, 'Choice Belt', { kind: 'attacker', amount: '50' })
    entered = enter(entered, 'Practice Studio', 'never')
    const other = evolvePokemon(entered, 2, ref('Dragapult ex'))
    expect(find(other, 'Ember')).toMatchObject({ notCounted: 1, outcome: { total: 60 } })
    expect(find(entered, 'Vine', 'opponent').notCounted).toBe(1)
    // Two belts can do something else than one.
    const two = attach(entered, 1, 'tools', ref('Choice Belt'))
    expect(attacksOf(two).texts[0]).toMatchObject({ copies: 2, effect: null })
  })

  it('can change HP and Weakness, and prevent damage', () => {
    expect(
      outcome(enter(board, 'Practice Studio', { kind: 'hp', amount: '-30' }), 'Ember'),
    ).toMatchObject({ remainingHp: 180, hits: 2 })
    const weak = enter(board, 'Practice Studio', { kind: 'weakness', change: 'None' })
    expect(outcome(weak, 'Ember').total).toBe(30)
    const conflict = enter(weak, 'Choice Belt', { kind: 'weakness', change: '×4' })
    expect(find(conflict, 'Ember').outcome).toMatchObject({ known: false })
    const prevented = enter(board, 'Practice Studio', { kind: 'prevents' })
    expect(outcome(prevented, 'Ember').total).toBe(0)
    const { key } = find(prevented, 'Ember')
    const ignoring = setAttackEntry(prevented, key, { ignoresTargetEffects: true })
    expect(outcome(ignoring, 'Ember').total).toBe(90)
  })

  it('include Abilities, Special Energy, played Trainers and cards that left the card data', () => {
    let full = place(DUEL, 'you', 'bench', 'Meganium')
    full = place(full, 'you', 'bench', 'Meganium')
    full = attach(full, 2, 'energy', ref('Jet Energy'))
    full = addToPile(full, 'opponent', 'played', ref('Lost Card'))
    expect(
      attacksOf(full).texts.map(({ source, title, place, copies }) => [
        source,
        title,
        place,
        copies,
      ]),
    ).toEqual([
      ['Jet Energy', null, 'target', 1],
      ['Meganium', 'Wild Growth', 'own Pokémon', 2],
      ['Lost Card', null, 'other played', 1],
    ])
    expect(attacksOf(full).texts[2]!.text).toBeNull()
  })
})
