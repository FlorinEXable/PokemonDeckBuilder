import { describe, expect, it } from 'vitest'
import { findAttacks, type AttackResult } from '../../src/core/board/attacks'
import {
  addPokemon,
  addToPile,
  attach,
  NEW_BOARD,
  setAttackEntry,
  setCounters,
  setFirstTurn,
  setNumber,
  setStadium,
  setTarget,
  setTextEffect,
  toggleCondition,
  type Board,
  type BoardCard,
  type SideName,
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
const EX = ['Rule Box', 'ex']
const card = (name: string, changes: Partial<Card>): Card => ({
  ...EMPTY,
  id: name,
  name,
  ...changes,
})
/** `texts` are attacks: the name is that of the Pokémon and a number, from 1. */
const pokemon = (
  name: string,
  type: string,
  hp: number,
  texts: [damage: string, effect: string, cost?: string[]][],
  changes: Partial<Card> = {},
) =>
  card(name, {
    stage: 'Basic',
    hp,
    types: [type],
    retreat: 1,
    attacks: texts.map(([damage, effect, cost = []], index): Attack => ({
      name: `${name} ${index + 1}`,
      cost,
      damage: damage ? parseInt(damage) : null,
      damageSymbol: /\D$/.exec(damage)?.[0] ?? null,
      effect: effect || null,
    })),
    ...changes,
  })

const BENCH_RULE = " (Don't apply Weakness and Resistance for Benched Pokémon.)"

// The texts are those of the real cards.
const CARDS = [
  pokemon(
    'Teal Mask Ogerpon ex',
    'Grass',
    210,
    [
      [
        '30+',
        'This attack does 30 more damage for each Energy attached to both Active Pokémon.',
        ['Grass', 'Grass', 'Grass'],
      ],
    ],
    { tags: ['Tera', ...EX] },
  ),
  pokemon('Meganium', 'Grass', 160, [], {
    stage: 'Stage 2',
    abilities: [
      {
        name: 'Wild Growth',
        type: 'Ability',
        effect:
          "Each Basic {G} Energy attached to all of your Pokémon provides {G}{G} Energy. The effect of Wild Growth doesn't stack.",
      },
    ],
  }),
  pokemon('Tangela', 'Grass', 210, [], {
    weaknesses: [{ type: 'Fire', value: '×2' }],
    resistances: [{ type: 'Fire', value: '-30' }],
  }),
  pokemon('Dragapult ex', 'Dragon', 320, [
    ['70', ''],
    ['200', `Put 6 damage counters on your opponent's Benched Pokémon in any way you like.`],
  ]),
  pokemon('Lapras', 'Fire', 130, [
    ['10+', 'Flip a coin. If heads, this attack does 20 more damage.'],
    ['30×', 'Flip 3 coins. This attack does 30 damage for each heads.'],
    ['20×', 'Flip a coin until you get tails. This attack does 20 damage for each heads.'],
    ['30', 'Flip a coin. If tails, this attack does nothing.'],
    [
      '10+',
      'Flip 3 coins. If 1 of them is heads, this attack does 20 more damage. If 2 of them are heads, this attack does 50 more damage. If all of them are heads, this attack does 80 more damage.',
    ],
    [
      '80×',
      'Flip a coin for each Energy attached to this Pokémon. This attack does 80 damage for each heads.',
    ],
  ]),
  pokemon('Kyogre', 'Fire', 130, [
    [
      '120+',
      'If a Stadium is in play, this attack does 120 more damage. Then, discard that Stadium.',
    ],
    ['150', "This attack's damage isn't affected by Weakness or Resistance."],
    ['20+', 'This attack does 20 more damage for each Energy card in your discard pile.'],
    ['80×', 'This attack does 80 damage for each Prize card you have taken.'],
    ['50×', "This attack does 50 damage for each card in your opponent's hand."],
    ['290-', 'This attack does 10 less damage for each damage counter on this Pokémon.'],
    [
      '30+',
      "If any of your Pokémon were Knocked Out by damage from an attack during your opponent's last turn, this attack does 90 more damage.",
    ],
    [
      '120×',
      'Discard up to 2 Energy cards from this Pokémon, and this attack does 120 damage for each card you discarded in this way.',
    ],
  ]),
  pokemon('Greninja', 'Fire', 130, [
    [
      '120',
      `This attack also does 50 damage to 1 of your opponent's Benched Pokémon.${BENCH_RULE}`,
    ],
    ['', `This attack does 50 damage to 1 of your opponent's Pokémon.${BENCH_RULE}`],
    ['', "Place damage counters on your opponent's Active Pokémon until its remaining HP is 50."],
    [
      '',
      "If your opponent's Active Pokémon is affected by a Special Condition, it is Knocked Out.",
    ],
    [
      '',
      "Switch in 1 of your opponent's Benched Pokémon to the Active Spot. This attack does 40 damage to the new Active Pokémon.",
    ],
    ['20', "Before doing damage, discard all Pokémon Tools from your opponent's Active Pokémon."],
  ]),
  pokemon("N's Zoroark ex", 'Darkness', 280, [
    ['', "Choose 1 of your Benched N's Pokémon's attacks and use it as this attack.", ['Darkness']],
  ]),
  pokemon("N's Reshiram", 'Dragon', 130, [
    ['20×', 'This attack does 20 damage for each damage counter on this Pokémon.', ['Fire']],
    ['170', ''],
  ]),
  pokemon('Ledian', 'Fire', 90, [
    [
      '30',
      "During your next turn, attacks used by this Pokémon do 100 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).",
    ],
  ]),
  pokemon('Slowking', 'Fire', 120, [
    [
      '',
      "Discard the top card of your deck, and if that card is a Pokémon that doesn't have a Rule Box, choose 1 of its attacks and use it as this attack.",
    ],
    [
      '',
      'If you go first, you can use this attack during your first turn. Discard your hand and draw 5 cards.',
    ],
  ]),
  card('Brave Bangle', {
    category: 'Trainer',
    trainerType: 'Tool',
    effect:
      "The Pokémon this card is attached to takes 30 less damage from attacks from your opponent's Pokémon (after applying Weakness and Resistance).",
  }),
  card('Community Center', {
    category: 'Trainer',
    trainerType: 'Stadium',
    effect:
      "Once during each player's turn, if that player played a Supporter card from their hand, they may heal 10 damage from each of their Pokémon.",
  }),
  card('Basic Grass Energy', { category: 'Energy', energyType: 'Basic', types: ['Grass'] }),
  card('Basic Fire Energy', { category: 'Energy', energyType: 'Basic', types: ['Fire'] }),
]
const cards = new Map(CARDS.map((stored) => [stored.id, stored]))
const ref = (name: string): BoardCard => ({ id: name, name, kind: '', setName: 'Set', number: '1' })
const add = (board: Board, side: SideName, spot: 'active' | 'bench', name: string) =>
  addPokemon(board, side, spot, ref(name))
/** The attacker is Pokémon 1, and the target 2. */
const duel = (attacker: string, target = 'Tangela') =>
  add(add(NEW_BOARD, 'you', 'active', attacker), 'opponent', 'active', target)
const withEnergy = (board: Board, key: number, name: string, count: number) =>
  Array.from({ length: count }).reduce<Board>(
    (last) => attach(last, key, 'energy', ref(name)),
    board,
  )

function find(board: Board, name: string): AttackResult {
  const found = findAttacks(board, 'you', cards).attacks.find(({ attack }) => attack.name === name)
  if (!found) throw new Error(`${name} is not there`)
  return found
}
function range(board: Board, name: string) {
  const { outcome, highest, unlimited, notCounted } = find(board, name)
  if (!outcome.known) throw new Error(outcome.problem)
  expect(notCounted).toBe(0)
  return [outcome.total, ...(highest ? [highest.total] : []), ...(unlimited ? ['or more'] : [])]
}
/** Answers the only question of an attack. */
function reply(board: Board, name: string, answer: string) {
  const { key, questions } = find(board, name)
  return setAttackEntry(board, key, { answers: { [questions[0]!.key]: answer } })
}

describe('Myriad Leaf Shower', () => {
  const attack = 'Teal Mask Ogerpon ex 1'
  const board = withEnergy(
    withEnergy(duel('Teal Mask Ogerpon ex'), 1, 'Basic Grass Energy', 3),
    2,
    'Basic Fire Energy',
    2,
  )

  it('counts the Energy of both Active Pokémon', () => {
    expect(range(board, attack)).toEqual([180])
    const { outcome } = find(board, attack)
    expect(outcome.known && outcome.steps[0]).toEqual({
      name: 'Base damage',
      change: '30 + 30 × 5',
      damage: 180,
    })
  })

  it('counts double with Meganium, however many there are', () => {
    const one = add(board, 'you', 'bench', 'Meganium')
    expect(range(one, attack)).toEqual([270])
    expect(range(add(one, 'you', 'bench', 'Meganium'), attack)).toEqual([270])
    // Only for its own player.
    expect(range(add(board, 'opponent', 'bench', 'Meganium'), attack)).toEqual([180])
  })
})

describe('coins', () => {
  it('give a range, until the number of heads is entered', () => {
    const board = duel('Lapras', 'Dragapult ex')
    expect(range(board, 'Lapras 1')).toEqual([10, 30])
    expect(range(reply(board, 'Lapras 1', '1'), 'Lapras 1')).toEqual([30])
    expect(range(reply(board, 'Lapras 1', '0'), 'Lapras 1')).toEqual([10])
    expect(range(board, 'Lapras 2')).toEqual([0, 90])
    expect(range(reply(board, 'Lapras 2', '2'), 'Lapras 2')).toEqual([60])
    expect(range(board, 'Lapras 4')).toEqual([0, 30])
    expect(range(board, 'Lapras 5')).toEqual([10, 90])
    expect(range(reply(board, 'Lapras 5', '2'), 'Lapras 5')).toEqual([60])
  })

  it('have no limit when they are flipped until tails', () => {
    const board = duel('Lapras', 'Dragapult ex')
    expect(range(board, 'Lapras 3')).toEqual([0, 400, 'or more'])
    expect(range(reply(board, 'Lapras 3', '4'), 'Lapras 3')).toEqual([80])
  })

  it('can depend on the board, which limits the answer', () => {
    const board = withEnergy(duel('Lapras', 'Dragapult ex'), 1, 'Basic Fire Energy', 2)
    expect(range(board, 'Lapras 6')).toEqual([0, 160])
    expect(range(duel('Lapras', 'Dragapult ex'), 'Lapras 6')).toEqual([0])
    expect(find(reply(board, 'Lapras 6', '3'), 'Lapras 6').outcome).toEqual({
      known: false,
      problem: 'Correct the answer to “Number of heads”.',
    })
  })

  it('come before Weakness and Resistance', () => {
    // 10 × 2 − 30, and 30 × 2 − 30.
    expect(range(duel('Lapras'), 'Lapras 1')).toEqual([0, 30])
  })
})

describe('what is on the board', () => {
  const board = duel('Kyogre', 'Dragapult ex')

  it('is counted', () => {
    expect(range(board, 'Kyogre 1')).toEqual([120])
    expect(range(setStadium(board, ref('Community Center')), 'Kyogre 1')).toEqual([240])
    const discard = ['Basic Fire Energy', 'Tangela', 'Basic Fire Energy'].reduce(
      (last, name) => addToPile(last, 'you', 'discard', ref(name)),
      board,
    )
    expect(range(discard, 'Kyogre 3')).toEqual([60])
    expect(range(setNumber(board, 'you', 'prizes', 4), 'Kyogre 4')).toEqual([160])
    expect(range(setNumber(board, 'opponent', 'hand', 3), 'Kyogre 5')).toEqual([150])
    expect(range(setCounters(board, 1, 4), 'Kyogre 6')).toEqual([250])
  })

  it('is asked when the board does not hold it', () => {
    expect(range(board, 'Kyogre 7')).toEqual([30, 120])
    expect(find(board, 'Kyogre 7').questions).toMatchObject([{ kind: 'yes-no' }])
    expect(range(reply(board, 'Kyogre 7', '1'), 'Kyogre 7')).toEqual([120])
    // No more can be discarded than there is.
    expect(range(board, 'Kyogre 8')).toEqual([0])
    expect(range(withEnergy(board, 1, 'Basic Fire Energy', 1), 'Kyogre 8')).toEqual([0, 120])
    expect(range(withEnergy(board, 1, 'Basic Fire Energy', 3), 'Kyogre 8')).toEqual([0, 240])
  })

  it('can be ignored', () => {
    expect(range(duel('Kyogre'), 'Kyogre 2')).toEqual([150])
  })
})

describe('the target', () => {
  const board = add(duel('Greninja'), 'opponent', 'bench', 'Dragapult ex')
  const onBench = setTarget(board, 'you', 3)

  it('on the Bench gets only what the text gives it', () => {
    expect(range(board, 'Greninja 1')).toEqual([210])
    expect(range(onBench, 'Greninja 1')).toEqual([50])
    // × 2 − 30 for the Active Pokémon only.
    expect(range(board, 'Greninja 2')).toEqual([70])
    expect(range(onBench, 'Greninja 2')).toEqual([50])
    expect(find(onBench, 'Greninja 3').outcome).toMatchObject({ known: false })
  })

  it('gets damage counters without Weakness and Resistance', () => {
    const { outcome } = find(setCounters(board, 2, 3), 'Greninja 3')
    expect(outcome).toMatchObject({ total: 130, counters: 130, remainingHp: 180, hits: null })
    const spread = setTarget(add(duel('Dragapult ex'), 'opponent', 'bench', 'Tangela'), 'you', 3)
    expect(range(spread, 'Dragapult ex 2')).toEqual([0, 60])
  })

  it('can be Knocked Out by the text', () => {
    expect(find(board, 'Greninja 4').outcome).toMatchObject({ knocksOut: false, total: 0 })
    expect(find(toggleCondition(board, 2, 'Poisoned'), 'Greninja 4').outcome).toMatchObject({
      knocksOut: true,
      hits: 1,
      applied: 210,
    })
  })

  it('can become the Active Pokémon first', () => {
    const other = setTarget(
      add(duel('Greninja', 'Dragapult ex'), 'opponent', 'bench', 'Tangela'),
      'you',
      3,
    )
    // 40 × 2 − 30.
    expect(range(other, 'Greninja 5')).toEqual([50])
    expect(find(board, 'Greninja 5').outcome).toMatchObject({ known: false })
  })

  it('can lose its Tools first', () => {
    const armed = attach(duel('Greninja', 'Dragapult ex'), 2, 'tools', ref('Brave Bangle'))
    expect(range(armed, 'Greninja 6')).toEqual([20])
    expect(range(armed, 'Greninja 2')).toEqual([20])
  })
})

describe('other attacks', () => {
  it('can be used by an attack that copies them, for its own cost', () => {
    const board = add(duel("N's Zoroark ex"), 'you', 'bench', "N's Reshiram")
    expect(find(board, "N's Zoroark ex 1").outcome).toMatchObject({ known: false })
    expect(range(board, "N's Reshiram 2")).toEqual([170])
    expect(find(board, "N's Reshiram 2")).toMatchObject({
      cost: ['Darkness'],
      from: "N's Reshiram, with N's Zoroark ex 1",
    })
    // "This Pokémon" is the one that attacks.
    expect(range(setCounters(board, 1, 5), "N's Reshiram 1")).toEqual([100])
  })

  it('of the last turn count only when the user says so', () => {
    const board = duel('Ledian', 'Dragapult ex')
    expect(range(board, 'Ledian 1')).toEqual([30])
    const { texts, notes } = findAttacks(board, 'you', cards)
    expect(notes.join(' ')).toContain('If Ledian used Ledian 1 last turn')
    const text = texts.find(({ lastTurn }) => lastTurn)!
    const entered = setTextEffect(board, text, { kind: 'attacker', amount: '100' })
    expect(range(entered, 'Ledian 1')).toEqual([130])
  })
})

describe('a text', () => {
  it('that is not recognised marks the damage until the user enters it', () => {
    const board = duel('Slowking')
    const { key, notCounted, rest } = find(board, 'Slowking 1')
    expect(notCounted).toBe(1)
    expect(rest).toContain('Discard the top card')
    expect(find(setAttackEntry(board, key, { complete: true }), 'Slowking 1').notCounted).toBe(0)
  })

  it('can allow the attack in the first turn', () => {
    const board = setFirstTurn(duel('Slowking'), true)
    const warnings = (name: string) => find(board, name).warnings.join(' ')
    expect(warnings('Slowking 1')).toContain('cannot attack on their first turn')
    expect(warnings('Slowking 2')).not.toContain('first turn')
  })

  it('counts no more once the user enters the base damage', () => {
    const board = duel('Lapras', 'Dragapult ex')
    const { key } = find(board, 'Lapras 2')
    expect(range(setAttackEntry(board, key, { baseDamage: '70' }), 'Lapras 2')).toEqual([70])
    // An older entry for a text that the app reads now does not count.
    expect(range(setAttackEntry(board, key, { counters: '5' }), 'Lapras 2')).toEqual([0, 90])
  })
})
