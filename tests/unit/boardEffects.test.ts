import { describe, expect, it } from 'vitest'
import { findAttacks, type AttackResult } from '../../src/core/board/attacks'
import { readText, type TextKind } from '../../src/core/board/effects'
import {
  addPokemon,
  addToPile,
  applyDamage,
  attach,
  moveToActive,
  NEW_BOARD,
  setAttackEntry,
  setCounters,
  setFirstTurn,
  setNumber,
  setStadium,
  setTarget,
  setTurn,
  toggleCondition,
  type Board,
  type BoardCard,
  type SideName,
} from '../../src/core/board/state'
import { viewBoard } from '../../src/core/board/view'
import type { Card } from '../../src/shared/cards'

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

/** Its only attack is "Hit", without a text, unless `changes` has others. */
const pokemon = (
  name: string,
  stage: string,
  type: string,
  hp: number,
  changes: Partial<Card> & { ability?: string; cost?: string[]; damage?: number } = {},
): Card => {
  const { ability, cost = [], damage = 100, ...rest } = changes
  return {
    ...EMPTY,
    id: name,
    name,
    stage,
    hp,
    types: [type],
    attacks: [{ name: 'Hit', cost, damage, damageSymbol: null, effect: null }],
    abilities: ability ? [{ name: `${name}'s Ability`, type: 'Ability', effect: ability }] : [],
    ...rest,
  }
}
const other = (name: string, kind: string, effect: string): Card => ({
  ...EMPTY,
  id: name,
  name,
  category: kind === 'Energy' ? 'Energy' : 'Trainer',
  trainerType: kind === 'Energy' ? null : kind,
  energyType: kind === 'Energy' ? 'Special' : null,
  effect,
})

// The texts are those of the real cards. The attacks are simple ones, to see only what the texts do.
const CARDS = [
  pokemon('Teal Mask Ogerpon ex', 'Basic', 'Grass', 210, {
    tags: ['Tera', ...EX],
    cost: ['Grass', 'Grass', 'Grass'],
    ability:
      'Once during your turn, you may attach a Basic {G} Energy card from your hand to this Pokémon. If you attached Energy to a Pokémon in this way, draw a card.',
  }),
  pokemon('Meganium', 'Stage 2', 'Grass', 160, {
    ability:
      "Each Basic {G} Energy attached to all of your Pokémon provides {G}{G} Energy. The effect of Wild Growth doesn't stack.",
  }),
  pokemon("Hop's Zacian ex", 'Basic', 'Metal', 230, { tags: EX, cost: ['Metal', 'Colorless'] }),
  pokemon("Hop's Snorlax", 'Basic', 'Colorless', 150, {
    ability:
      "Attacks used by your Hop's Pokémon do 30 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance). The effect of Extra Helpings doesn't stack.",
  }),
  pokemon('Dragapult ex', 'Stage 2', 'Dragon', 320, { tags: ['Tera', ...EX] }),
  pokemon('Archaludon ex', 'Stage 1', 'Metal', 300, {
    tags: EX,
    weaknesses: [{ type: 'Fire', value: '×2' }],
    resistances: [{ type: 'Grass', value: '-30' }],
  }),
  pokemon("Lillie's Clefairy ex", 'Basic', 'Psychic', 190, {
    tags: EX,
    ability:
      "The Weakness of each of your opponent's {N} Pokémon in play is now {P}. (Apply Weakness as ×2.)",
  }),
  pokemon('Noctowl', 'Stage 1', 'Colorless', 100, {
    ability: 'Prevent all damage done to this Pokémon by attacks from your opponent’s Pokémon ex.',
  }),
  pokemon('Flutter Mane', 'Basic', 'Psychic', 90, {
    tags: ['Ancient'],
    abilities: [
      {
        name: 'Midnight Fluttering',
        type: 'Ability',
        effect:
          "As long as this Pokémon is in the Active Spot, your opponent's Active Pokémon has no Abilities, except for Midnight Fluttering.",
      },
    ],
  }),
  pokemon('Klefki', 'Basic', 'Psychic', 70, {
    abilities: [
      {
        name: 'Mischievous Lock',
        type: 'Ability',
        effect:
          "As long as this Pokémon is in the Active Spot, Basic Pokémon in play (both yours and your opponent's) have no Abilities, except for Mischievous Lock.",
      },
    ],
  }),
  pokemon('Galvantula', 'Stage 1', 'Lightning', 110, {
    ability:
      "Attacks used by this Pokémon do 50 more damage to your opponent's Active Pokémon that has an Ability (before applying Weakness and Resistance).",
  }),
  pokemon('Drednaw', 'Stage 1', 'Water', 140, {
    ability:
      "Prevent all damage done to this Pokémon by attacks from your opponent's Pokémon if that damage is 200 or more.",
  }),
  pokemon('Crustle', 'Stage 1', 'Grass', 150, {
    ability:
      'If this Pokémon has full HP and would be Knocked Out by damage from an attack, it is not Knocked Out, and its remaining HP becomes 10.',
  }),
  pokemon('Cinccino ex', 'Stage 1', 'Colorless', 240, {
    tags: EX,
    ability:
      'If any damage is done to this Pokémon by attacks, flip a coin. If heads, prevent that damage.',
  }),
  pokemon('Walking Wake ex', 'Basic', 'Dragon', 220, {
    tags: EX,
    ability:
      "Damage from attacks used by this Pokémon isn't affected by any effects on your opponent's Active Pokémon.",
  }),
  pokemon('Cornerstone Mask Ogerpon ex', 'Basic', 'Fighting', 210, {
    tags: ['Tera', ...EX],
    ability:
      "Prevent all damage from attacks done to this Pokémon by your opponent's Pokémon that have an Ability.",
  }),
  pokemon('Dusknoir', 'Stage 2', 'Psychic', 160, {
    ability:
      "Once during your turn, you may put 13 damage counters on 1 of your opponent's Pokémon. If you use this Ability, this Pokémon is Knocked Out.",
  }),
  pokemon('Psyduck', 'Basic', 'Water', 70, {
    ability:
      "Pokémon in play (both yours and your opponent's) lose any Ability that requires the Pokémon using it to Knock Out itself.",
  }),
  pokemon('Annihilape', 'Stage 2', 'Fighting', 150, {
    ability:
      'If this Pokémon has 2 or more damage counters on it, attacks used by this Pokémon do 120 more damage to your opponent’s Active Pokémon (before applying Weakness and Resistance).',
  }),
  pokemon('Kingambit', 'Stage 2', 'Darkness', 170, {
    ability:
      "Attacks used by this Pokémon do 30 more damage to your opponent's Active Pokémon for each Prize card your opponent has taken (before applying Weakness and Resistance).",
  }),
  pokemon('Shaymin', 'Basic', 'Grass', 80, {
    ability:
      "Prevent all damage done to your Benched Pokémon that don't have a Rule Box by attacks from your opponent's Pokémon. (Pokémon ex, Pokémon V, etc. have Rule Boxes.)",
  }),
  pokemon('Illumise', 'Basic', 'Grass', 80, {
    ability: 'If you have Volbeat in play, apply Weakness for both Active Pokémon as ×3.',
  }),
  pokemon('Volbeat', 'Basic', 'Fire', 80),
  pokemon('Carbink', 'Basic', 'Fighting', 80, {
    ability: 'As long as this Pokémon is in play, it is {F} and {P} type.',
  }),
  pokemon('Mew ex', 'Basic', 'Psychic', 160, {
    tags: EX,
    ability:
      'This Pokémon can use the attacks of any of your Benched Pokémon. (You still need the necessary Energy to use each attack.)',
  }),
  pokemon('Slaking ex', 'Stage 2', 'Colorless', 340, {
    tags: EX,
    ability: "If your opponent has no Pokémon ex or Pokémon V in play, this Pokémon can't attack.",
  }),
  pokemon('Meloetta ex', 'Basic', 'Psychic', 200, {
    tags: EX,
    ability: 'If you go first, this Pokémon can use attacks during your first turn.',
  }),
  pokemon('Feraligatr', 'Stage 2', 'Water', 180, {
    ability:
      "Once during your turn, you may put 5 damage counters on this Pokémon. If you do, during this turn, attacks used by this Pokémon do 120 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).",
  }),
  pokemon('Antique Root Fossil', 'Basic', 'Colorless', 60, {
    ability:
      "As long as this Pokémon is in the Active Spot, attacks used by your opponent's Basic Pokémon cost {C} more.",
  }),
  other(
    'Postwick',
    'Stadium',
    "Attacks used by Hop's Pokémon (both yours and your opponent's) do 30 more damage to the opponent's Active Pokémon (before applying Weakness and Resistance).",
  ),
  other(
    'Full Metal Lab',
    'Stadium',
    "{M} Pokémon (both yours and your opponent's) take 30 less damage from attacks from the opponent's Pokémon (after applying Weakness and Resistance).",
  ),
  other(
    'Gravity Mountain',
    'Stadium',
    "Each Stage 2 Pokémon in play (both yours and your opponent's) gets -30 HP.",
  ),
  other(
    "Team Rocket's Watchtower",
    'Stadium',
    "{C} Pokémon in play (both yours and your opponent's) have no Abilities.",
  ),
  other(
    'Jamming Tower',
    'Stadium',
    "Pokémon Tools attached to each Pokémon (both yours and your opponent's) have no effect.",
  ),
  other(
    'Maximum Belt',
    'Tool',
    "Attacks used by the Pokémon this card is attached to do 50 more damage to your opponent's Active Pokémon ex (before applying Weakness and Resistance).",
  ),
  other(
    "Hop's Choice Band",
    'Tool',
    "Attacks used by the Hop's Pokémon this card is attached to cost {C} less and do 30 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).",
  ),
  other(
    'Sparkling Crystal',
    'Tool',
    'When the Tera Pokémon this card is attached to uses an attack, that attack costs 1 Energy less. (The Energy can be of any type.)',
  ),
  other(
    'Mist Energy',
    'Energy',
    "As long as this card is attached to a Pokémon, it provides {C} Energy.\nPrevent all effects of attacks used by your opponent's Pokémon done to the Pokémon this card is attached to. (Existing effects are not removed. Damage is not an effect.)",
  ),
  other(
    'Prism Energy',
    'Energy',
    'As long as this card is attached to a Pokémon, it provides {C} Energy.\nIf this card is attached to a Basic Pokémon, this card provides every type of Energy but provides only 1 Energy at a time.',
  ),
  other(
    "Black Belt's Training",
    'Supporter',
    "During this turn, attacks used by your Pokémon do 40 more damage to your opponent's Active Pokémon ex (before applying Weakness and Resistance).",
  ),
  other(
    "Jasmine's Gaze",
    'Supporter',
    "During your opponent's next turn, all of your Pokémon take 30 less damage from attacks from your opponent's Pokémon (after applying Weakness and Resistance). (This includes new Pokémon that come into play.)",
  ),
  other(
    'Kieran',
    'Supporter',
    "Choose 1:\n• Switch your Active Pokémon with 1 of your Benched Pokémon.\n• During this turn, attacks used by your Pokémon do 30 more damage to your opponent's Active Pokémon ex and Active Pokémon V (before applying Weakness and Resistance).",
  ),
]
const cards = new Map(CARDS.map((card) => [card.id, card]))
const GRASS = 'Basic Grass Energy'
const ref = (name: string): BoardCard => ({ id: name, name, kind: '', setName: 'Set', number: '1' })

/** The attacker has the key 1 and the target 2. */
const duel = (attacker: string, target: string) =>
  addPokemon(
    addPokemon(NEW_BOARD, 'you', 'active', ref(attacker)),
    'opponent',
    'active',
    ref(target),
  )
const bench = (board: Board, side: SideName, name: string) =>
  addPokemon(board, side, 'bench', ref(name))
const withCards = (board: Board, key: number, kind: 'energy' | 'tools', ...names: string[]) =>
  names.reduce((last, name) => attach(last, key, kind, ref(name)), board)
const stadium = (board: Board, name: string) => setStadium(board, ref(name))
const play = (board: Board, side: SideName, name: string) =>
  addToPile(board, side, 'played', ref(name))

const hit = (board: Board, side: SideName = 'you'): AttackResult =>
  findAttacks(board, side, cards).attacks[0]!
function outcome(board: Board, side: SideName = 'you') {
  const found = hit(board, side).outcome
  if (!found.known) throw new Error(found.problem)
  return found
}
/** The damage, only when every text is counted. */
function damage(board: Board, side: SideName = 'you') {
  expect(hit(board, side).notCounted).toBe(0)
  return outcome(board, side).total
}
const textOf = (board: Board, source: string, side: SideName = 'you') =>
  findAttacks(board, side, cards).texts.find((text) => text.source === source)!
const energyOf = (board: Board, key: number) =>
  viewBoard(board, cards).pokemon.find((shown) => shown.pokemon.key === key)!.energy

describe('Energy', () => {
  it('counts what is provided, once for any number of Meganium', () => {
    let board = withCards(duel('Teal Mask Ogerpon ex', 'Volbeat'), 1, 'energy', GRASS, GRASS)
    expect(energyOf(board, 1)).toHaveLength(2)
    expect(hit(board).warnings.join()).toContain('Not enough Energy')
    board = bench(board, 'you', 'Meganium')
    expect(energyOf(board, 1)).toHaveLength(4)
    expect(hit(board)).toMatchObject({ warnings: [], notCounted: 0 })
    expect(energyOf(bench(board, 'you', 'Meganium'), 1)).toHaveLength(4)
    // Not for the other player.
    expect(energyOf(withCards(board, 2, 'energy', GRASS), 2)).toHaveLength(1)
  })

  it('of a Special Energy depends on the Pokémon', () => {
    const basic = withCards(duel('Volbeat', 'Noctowl'), 1, 'energy', 'Prism Energy')
    expect(energyOf(basic, 1)[0]).toContain('Fire')
    expect(energyOf(withCards(basic, 2, 'energy', 'Prism Energy'), 2)).toEqual([['Colorless']])
  })

  it('pays for a cost in the best way', () => {
    // The card that can be anything must pay for Metal, whatever the order.
    for (const energy of [
      ['Prism Energy', GRASS],
      [GRASS, 'Prism Energy'],
    ]) {
      const board = withCards(duel("Hop's Zacian ex", 'Volbeat'), 1, 'energy', ...energy)
      expect(hit(board).warnings).toEqual([])
    }
    const none = withCards(duel("Hop's Zacian ex", 'Volbeat'), 1, 'energy', GRASS, GRASS)
    expect(hit(none).warnings).toHaveLength(1)
  })
})

describe('more and less damage', () => {
  it('comes before Weakness or after Resistance', () => {
    const board = duel("Hop's Zacian ex", 'Archaludon ex')
    expect(damage(board)).toBe(100)
    expect(damage(stadium(board, 'Postwick'))).toBe(130)
    expect(damage(stadium(board, 'Full Metal Lab'))).toBe(70)
    expect(damage(withCards(board, 1, 'tools', 'Maximum Belt'))).toBe(150)
    // It counts for both players, and only for Hop's Pokémon.
    expect(damage(stadium(board, 'Postwick'), 'opponent')).toBe(100)
    // (100 + 50) − 30 for Resistance − 30.
    const grass = withCards(
      duel('Teal Mask Ogerpon ex', 'Archaludon ex'),
      1,
      'tools',
      'Maximum Belt',
    )
    expect(damage(stadium(grass, 'Full Metal Lab'))).toBe(90)
    expect(outcome(stadium(grass, 'Full Metal Lab')).steps.map(({ change }) => change)).toContain(
      '+50 Maximum Belt',
    )
  })

  it('only counts for the Pokémon that the text names', () => {
    const board = withCards(duel("Hop's Zacian ex", 'Volbeat'), 1, 'tools', 'Maximum Belt')
    expect(damage(board)).toBe(100)
    expect(textOf(board, 'Maximum Belt')).toMatchObject({ rest: null, counted: [] })
  })

  it('stacks only when the text allows it', () => {
    let board = bench(duel("Hop's Zacian ex", 'Volbeat'), 'you', "Hop's Snorlax")
    expect(damage(board)).toBe(130)
    board = bench(board, 'you', "Hop's Snorlax")
    expect(damage(board)).toBe(130)
    expect(damage(withCards(board, 1, 'tools', "Hop's Choice Band", "Hop's Choice Band"))).toBe(190)
  })

  it('can depend on damage counters and Prizes', () => {
    const ape = duel('Annihilape', 'Volbeat')
    expect(damage(setCounters(ape, 1, 1))).toBe(100)
    expect(damage(setCounters(ape, 1, 2))).toBe(220)
    const king = duel('Kingambit', 'Volbeat')
    expect(damage(king)).toBe(100)
    expect(damage(setNumber(king, 'opponent', 'prizes', 2))).toBe(220)
    expect(damage(setNumber(king, 'you', 'prizes', 2))).toBe(100)
  })

  it('of a Trainer counts in the turn that its text says', () => {
    const board = duel("Hop's Zacian ex", 'Archaludon ex')
    const belt = play(board, 'you', "Black Belt's Training")
    expect(damage(belt)).toBe(140)
    expect(damage(setTurn(belt, 'opponent'))).toBe(100)
    expect(textOf(setTurn(belt, 'opponent'), "Black Belt's Training").counted!.join()).toContain(
      'only in the turn',
    )
    const gaze = play(board, 'opponent', "Jasmine's Gaze")
    expect(damage(gaze)).toBe(70)
    expect(damage(gaze, 'opponent')).toBe(100)
  })
})

describe('HP and Weakness', () => {
  it('change with the cards in play', () => {
    const board = duel("Lillie's Clefairy ex", 'Dragapult ex')
    expect(damage(board)).toBe(200)
    expect(outcome(board).remainingHp).toBe(320)
    expect(outcome(stadium(board, 'Gravity Mountain'))).toMatchObject({ remainingHp: 290, hits: 2 })
    // The Weakness is to {P}, whoever attacks.
    const benched = bench(duel('Volbeat', 'Dragapult ex'), 'you', "Lillie's Clefairy ex")
    expect(damage(benched)).toBe(100)
  })

  it('can count three times, but only where there is Weakness', () => {
    const board = bench(duel('Volbeat', 'Archaludon ex'), 'you', 'Illumise')
    expect(damage(board)).toBe(300)
    expect(damage(moveToActive(board, 3))).toBe(70)
  })

  it('counts both types of a Pokémon', () => {
    const board = bench(duel('Carbink', 'Dragapult ex'), 'you', "Lillie's Clefairy ex")
    expect(damage(board)).toBe(200)
  })
})

describe('prevented damage', () => {
  it('depends on the attacker, the place and the amount', () => {
    expect(damage(duel("Hop's Zacian ex", 'Noctowl'))).toBe(0)
    expect(damage(duel('Volbeat', 'Noctowl'))).toBe(100)
    const turtle = duel('Annihilape', 'Drednaw')
    expect(damage(turtle)).toBe(100)
    expect(damage(setCounters(turtle, 1, 2))).toBe(0)
  })

  it('protects the Bench', () => {
    let board = bench(duel('Volbeat', 'Shaymin'), 'opponent', 'Noctowl')
    board = setTarget(board, 'you', 3)
    // "Hit" has no text, so it cannot reach the Bench. The text of the Ability still says what it does.
    expect(textOf(board, 'Shaymin').counted).toEqual(['Prevents all damage'])
    const ex = setTarget(bench(duel('Volbeat', 'Shaymin'), 'opponent', 'Mew ex'), 'you', 3)
    expect(textOf(ex, 'Shaymin').counted).toEqual([])
  })

  it('leaves 10 HP only with full HP, and not after damage counters', () => {
    const board = setCounters(duel('Annihilape', 'Crustle'), 1, 2)
    expect(outcome(board)).toMatchObject({ total: 220, hits: 2, survivesBy: 'Crustle' })
    expect(outcome(setCounters(board, 2, 1))).toMatchObject({ hits: 1, survivesBy: null })
    const placed = setAttackEntry(board, hit(board).key, { counters: '1' })
    expect(outcome(placed)).toMatchObject({ hits: 1, survivesBy: null })
  })

  it('leaves 10 HP when the attack is applied', () => {
    const board = setCounters(duel('Annihilape', 'Crustle'), 1, 2)
    const { applied } = outcome(board)
    expect(applied).toBe(140)
    expect(outcome(applyDamage(board, 2, applied))).toMatchObject({ remainingHp: 10, applied: 220 })
  })

  it('includes damage counters when the text prevents effects', () => {
    const board = duel('Volbeat', 'Archaludon ex')
    const placed = setAttackEntry(board, hit(board).key, { counters: '3' })
    expect(outcome(placed)).toMatchObject({ total: 230, countersPreventedBy: null })
    expect(outcome(withCards(placed, 2, 'energy', 'Mist Energy'))).toMatchObject({
      total: 200,
      countersPreventedBy: 'Mist Energy',
    })
  })

  it('by a coin is said beside the damage', () => {
    const board = duel('Volbeat', 'Cinccino ex')
    expect(damage(board)).toBe(100)
    expect(hit(board).warnings.join()).toContain('Cinccino ex: flip a coin')
    // The coin is an effect on the target.
    expect(hit(duel('Walking Wake ex', 'Cinccino ex')).warnings).toEqual([])
    const ignores = setAttackEntry(board, hit(board).key, { ignoresTargetEffects: true })
    expect(hit(ignores).warnings).toEqual([])
  })
})

describe('removed Abilities and Tools', () => {
  it('do nothing', () => {
    const owl = duel("Hop's Zacian ex", 'Noctowl')
    expect(damage(stadium(owl, "Team Rocket's Watchtower"))).toBe(100)
    const spider = duel('Galvantula', 'Noctowl')
    expect(damage(spider)).toBe(150)
    expect(damage(stadium(spider, "Team Rocket's Watchtower"))).toBe(100)
    const belt = withCards(duel("Hop's Zacian ex", 'Archaludon ex'), 1, 'tools', 'Maximum Belt')
    expect(damage(stadium(belt, 'Jamming Tower'))).toBe(100)
    expect(textOf(stadium(belt, 'Jamming Tower'), 'Maximum Belt').counted).toEqual([
      'No effect, because of Jamming Tower',
    ])
  })

  it('can be only those that Knock Out their own user', () => {
    const board = duel('Dusknoir', 'Cornerstone Mask Ogerpon ex')
    expect(damage(board)).toBe(0)
    expect(damage(bench(board, 'you', 'Psyduck'))).toBe(100)
    // Other Abilities stay.
    expect(damage(bench(duel('Galvantula', 'Noctowl'), 'you', 'Psyduck'))).toBe(150)
  })

  it('need no entry, also when the text is not recognised', () => {
    expect(hit(duel('Feraligatr', 'Volbeat')).notCounted).toBe(1)
    expect(hit(duel('Feraligatr', 'Flutter Mane')).notCounted).toBe(0)
    // Only in the Active Spot.
    const benched = bench(duel('Feraligatr', 'Volbeat'), 'opponent', 'Flutter Mane')
    expect(hit(benched).notCounted).toBe(1)
  })

  it('are not guessed when two of them remove each other', () => {
    // Klefki is a Basic Pokémon, and so is Flutter Mane.
    const found = hit(duel('Klefki', 'Flutter Mane')).outcome
    expect(found).toMatchObject({ known: false })
    expect(JSON.stringify(found)).toContain('remove each other')
    // Two of the same spare each other.
    expect(hit(duel('Klefki', 'Klefki')).outcome.known).toBe(true)
  })
})

describe('the attacks', () => {
  it('cost more or less', () => {
    const board = duel("Hop's Zacian ex", 'Antique Root Fossil')
    expect(hit(board).cost).toEqual(['Metal', 'Colorless', 'Colorless'])
    const band = withCards(board, 1, 'tools', "Hop's Choice Band")
    expect(hit(band).cost).toEqual(['Metal', 'Colorless'])
    expect(hit(band).costChanges).toHaveLength(2)
    // Energy of a type stays.
    const two = withCards(duel("Hop's Zacian ex", 'Volbeat'), 1, 'tools', "Hop's Choice Band")
    expect(hit(withCards(two, 1, 'tools', "Hop's Choice Band")).cost).toEqual(['Metal'])
    const tera = withCards(duel('Teal Mask Ogerpon ex', 'Volbeat'), 1, 'energy', GRASS, GRASS)
    expect(hit(tera).warnings).toHaveLength(1)
    expect(hit(withCards(tera, 1, 'tools', 'Sparkling Crystal')).warnings).toEqual([])
  })

  it('of the Bench can be used by Mew ex', () => {
    const board = bench(duel('Mew ex', 'Volbeat'), 'you', 'Annihilape')
    const { attacks } = findAttacks(board, 'you', cards)
    expect(attacks.map(({ from }) => from)).toEqual([null, 'Annihilape'])
  })

  it('warn when the Pokémon cannot attack', () => {
    const warnings = (board: Board) => hit(board).warnings.join()
    expect(warnings(duel('Slaking ex', 'Volbeat'))).toContain('cannot attack now')
    expect(warnings(duel('Slaking ex', 'Mew ex'))).toBe('')
    const first = setFirstTurn(duel('Volbeat', 'Volbeat'), true)
    expect(warnings(first)).toContain('first turn')
    expect(hit(first, 'opponent').warnings).toEqual([])
    expect(warnings(setFirstTurn(duel('Meloetta ex', 'Volbeat'), true))).toBe('')
  })
})

describe('reading a text', () => {
  const rest = (text: string, kind: TextKind = 'ability') => readText(text, kind).rest

  it('leaves over what no rule recognises, and still counts the rest', () => {
    const { effects, rest } = readText(
      'As long as this card is attached to a Pokémon, it provides {C} Energy.\nIts attacks do double damage.',
      'energy',
    )
    expect(effects).toMatchObject([{ kind: 'provides', energy: [['Colorless']] }])
    expect(rest).toBe('Its attacks do double damage.')
    const energy =
      'As long as you have a full Bench, this Pokémon takes 30 less damage from attacks (after applying Weakness and Resistance).'
    expect(readText(energy, 'ability')).toMatchObject({ effects: [], rest: energy })
  })

  it('does not count what may not have happened', () => {
    expect(readText(cards.get('Kieran')!.effect!, 'played')).toMatchObject({ effects: [] })
    expect(rest(cards.get('Kieran')!.effect!, 'played')).toContain('Choose 1')
    const used = 'Once during your turn, you may use this Ability. This Pokémon gets +50 HP.'
    expect(readText(used, 'ability')).toMatchObject({
      effects: [],
      rest: 'This Pokémon gets +50 HP.',
    })
    // Only a Trainer is played.
    const turn =
      "During this turn, attacks used by your Pokémon do 60 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance)."
    expect(rest(turn, 'played')).toBeNull()
    expect(rest(turn)).toBe(turn)
  })

  it('knows sentences that never change damage, but not those that might', () => {
    for (const text of [
      'Heal 30 damage from 1 of your Pokémon.',
      'Search your deck for a Pokémon, reveal it, and put it into your hand. Then, shuffle your deck.',
      "If this Pokémon is in the Active Spot and is damaged by an attack from your opponent's Pokémon (even if this Pokémon is Knocked Out), place 3 damage counters on the Attacking Pokémon.",
      'The Retreat Cost of the Pokémon this card is attached to is {C}{C} less.',
    ]) {
      expect(readText(text, 'ability')).toMatchObject({ effects: [], rest: null })
    }
    for (const text of [
      'Attach this card to your Pokémon to double its damage.',
      "If this Pokémon is damaged by an attack from your opponent's Pokémon, discard a card and it takes 20 less damage.",
      'This Pokémon has no Weakness.',
      "If the Pokémon this card is attached to doesn't have a Rule Box, it gets +100 HP, and if it is Knocked Out by damage from an attack from your opponent's Pokémon, that player takes 1 more Prize card.",
      'Something new happens.',
    ]) {
      expect(rest(text)).toBe(text)
    }
    // Nobody is told about a coin that no rule recognises, so what it does is not counted.
    expect(
      rest(
        'If this Pokémon is Confused and is damaged by an attack, flip a coin. If heads, prevent that damage.',
      ),
    ).toBe('If heads, prevent that damage.')
  })
})

it('counts Poisoned only while the Pokémon is', () => {
  const mochi = other(
    'Binding Mochi',
    'Tool',
    "Attacks used by the Poisoned Pokémon this card is attached to do 40 more damage to your opponent's Active Pokémon (before applying Weakness and Resistance).",
  )
  const all = new Map([...cards, [mochi.id, mochi]])
  const board = withCards(duel('Volbeat', 'Volbeat'), 1, 'tools', mochi.name)
  const total = (shown: Board) => findAttacks(shown, 'you', all).attacks[0]!.outcome
  expect(total(board)).toMatchObject({ total: 100 })
  expect(total(toggleCondition(board, 1, 'Poisoned'))).toMatchObject({ total: 140 })
})
