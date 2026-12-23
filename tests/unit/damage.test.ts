import { describe, expect, it } from 'vitest'
import {
  calculateDamage,
  changeWeakness,
  formatChange,
  formatDamage,
  hitsToKnockOut,
  isTera,
  parseAmount,
  printedDamage,
  type DamageInput,
} from '../../src/core/damage'
import type { Attack } from '../../src/shared/cards'

const INPUT: DamageInput = {
  attackerTypes: ['Fire'],
  weaknesses: [{ type: 'Fire', value: '×2' }],
  resistances: [{ type: 'Fighting', value: '-30' }],
  baseDamage: 100,
  attackerEffects: [],
  targetEffects: [],
  preventedBy: null,
  onBench: false,
  ignoresWeakness: false,
  ignoresResistance: false,
  ignoresTargetEffects: false,
}
/** An effect of an unknown card. */
const by = (amount: number) => [{ source: null, amount }]
const BOTH: Partial<DamageInput> = { resistances: [{ type: 'Fire', value: '-30' }] }

function calculate(changes: Partial<DamageInput> = {}) {
  const result = calculateDamage({ ...INPUT, ...changes })
  if (!result.known) throw new Error(result.problem)
  return result
}
const damage = (changes?: Partial<DamageInput>) => calculate(changes).damage

describe('the damage order', () => {
  it('does the steps in the order of the rules', () => {
    const { steps } = calculate({ ...BOTH, attackerEffects: by(20), targetEffects: by(-10) })
    expect(steps).toEqual([
      { name: 'Base damage', change: '100', damage: 100 },
      { name: 'Effects on the attacker', change: '+20', damage: 120 },
      { name: 'Weakness', change: 'Fire ×2', damage: 240 },
      { name: 'Resistance', change: 'Fire −30', damage: 210 },
      { name: 'Effects on the target', change: '−10', damage: 200 },
    ])
  })

  it('doubles effects on the attacker, but not on the target', () => {
    expect(damage({ attackerEffects: by(30) })).toBe(260)
    expect(damage({ targetEffects: by(30) })).toBe(230)
  })

  it('applies Weakness before Resistance', () => {
    expect(damage(BOTH)).toBe(170)
  })

  it('stops when the base damage is 0', () => {
    const { damage, steps } = calculate({
      baseDamage: 0,
      attackerEffects: by(30),
      targetEffects: by(30),
    })
    expect(damage).toBe(0)
    expect(steps.map(({ name }) => name)).toEqual(['Base damage'])
  })

  it('never goes below 0, nor up again from there', () => {
    expect(damage({ baseDamage: 20, attackerEffects: by(-50), targetEffects: by(30) })).toBe(0)
    expect(damage({ ...BOTH, weaknesses: [], baseDamage: 20, targetEffects: by(30) })).toBe(0)
    expect(damage({ baseDamage: 20, targetEffects: by(-50) })).toBe(0)
  })
})

describe('Weakness and Resistance', () => {
  it('count only for the type of the attacker', () => {
    expect(damage({ attackerTypes: ['Water'] })).toBe(100)
    expect(damage({ attackerTypes: ['Fighting'] })).toBe(70)
    expect(damage({ attackerTypes: ['Water', 'Fire'] })).toBe(200)
  })

  it('use the printed value, also of older cards', () => {
    expect(damage({ weaknesses: [{ type: 'Fire', value: '+20' }] })).toBe(120)
    expect(damage({ weaknesses: [], resistances: [{ type: 'Fire', value: '-20' }] })).toBe(80)
  })

  it('do not count on the Bench, where effects still do', () => {
    expect(damage({ ...BOTH, onBench: true })).toBe(100)
    expect(damage({ onBench: true, attackerEffects: by(20), targetEffects: by(-30) })).toBe(90)
  })

  it('can be ignored by the attack, each on its own', () => {
    expect(damage({ ...BOTH, ignoresWeakness: true })).toBe(70)
    expect(damage({ ...BOTH, ignoresResistance: true })).toBe(200)
  })

  it('can be a Weakness that a card changed', () => {
    // Lillie's Clefairy ex makes Dragon Pokémon, which have no Weakness, weak to Psychic.
    const change = (value: Parameters<typeof changeWeakness>[1]) =>
      damage({ attackerTypes: ['Psychic'], weaknesses: changeWeakness(['Psychic'], value) })
    expect((['None', '×2', '×3', '×4'] as const).map(change)).toEqual([100, 200, 300, 400])
    // It counts once for an attacker with two types.
    const two = ['Fire', 'Water']
    expect(damage({ attackerTypes: two, weaknesses: changeWeakness(two, '×2') })).toBe(200)
  })

  it('are never guessed', () => {
    const problem = (changes: Partial<DamageInput>) => {
      const result = calculateDamage({ ...INPUT, ...changes })
      return result.known ? undefined : result.problem
    }
    const unreadable = [{ type: 'Fire', value: null }]
    expect(problem({ weaknesses: unreadable })).toContain('Weakness')
    expect(problem({ resistances: unreadable })).toContain('Resistance')
    expect(problem({ weaknesses: unreadable, attackerTypes: ['Water'] })).toBeUndefined()
    expect(problem({ weaknesses: unreadable, ignoresWeakness: true })).toBeUndefined()
    const two = [
      { type: 'Fire', value: '×2' },
      { type: 'Water', value: '×2' },
    ]
    expect(problem({ weaknesses: two })).toBeUndefined()
    expect(problem({ weaknesses: two, attackerTypes: ['Fire', 'Water'] })).toContain(
      'more than one',
    )
  })
})

it('names the cards behind the effects, and adds them up before stopping at 0', () => {
  const effects = [
    { source: 'Postwick', amount: 30 },
    { source: 'Maximum Belt', amount: 50 },
  ]
  const { steps } = calculate({ attackerEffects: effects })
  expect(steps[1]).toMatchObject({ change: '+30 Postwick, +50 Maximum Belt', damage: 180 })
  const targetEffects = [...by(-250), ...by(60)]
  expect(damage({ targetEffects })).toBe(10)
})

it('prevents all damage as the last step', () => {
  const { damage, steps } = calculate({ preventedBy: 'Neutralization Zone' })
  expect(damage).toBe(0)
  expect(steps.at(-1)).toEqual({ name: 'Prevented', change: 'Neutralization Zone', damage: 0 })
})

it('lets an attack ignore only the effects on the target', () => {
  const effects = { attackerEffects: by(10), targetEffects: by(-50), ignoresTargetEffects: true }
  expect(damage(effects)).toBe(220)
})

it('counts the hits to Knock Out', () => {
  expect(hitsToKnockOut(200, 200)).toBe(1)
  expect(hitsToKnockOut(210, 200)).toBe(2)
  expect(hitsToKnockOut(10, 200)).toBe(1)
  expect(hitsToKnockOut(200, 0)).toBeNull()
  expect(hitsToKnockOut(0, 0)).toBe(0)
})

it('reads typed amounts, and refuses what cannot be damage', () => {
  expect(['120', ' 30 ', '+30', ''].map((text) => parseAmount(text))).toEqual([120, 30, 30, 0])
  for (const text of ['30x', '25', '-30', '1e2', '99999']) expect(parseAmount(text)).toBeNull()
  expect(['-30', '−30', '-0'].map((text) => parseAmount(text, { signed: true }))).toEqual([
    -30, -30, 0,
  ])
  expect(parseAmount('7', { step: 1 })).toBe(7)
})

it('knows Tera Pokémon by their tag', () => {
  expect(isTera({ tags: ['ex', 'Tera'] })).toBe(true)
  expect(isTera({ tags: ['ex'] })).toBe(false)
})

it('writes changes with a sign', () => {
  expect([30, -30].map(formatChange)).toEqual(['+30', '−30'])
})

describe('printed damage', () => {
  const attack = (damage: number | null, damageSymbol: string | null = null): Attack => ({
    name: 'Tackle',
    cost: [],
    damage,
    damageSymbol,
    effect: null,
  })

  it('is used only when it is a plain number', () => {
    expect(printedDamage(attack(90))).toBe(90)
    for (const symbol of ['×', '+', '-']) expect(printedDamage(attack(30, symbol))).toBeNull()
    expect(printedDamage(attack(null))).toBeNull()
    expect(printedDamage(attack(null, '?'))).toBeNull()
  })

  it('is shown as on the card', () => {
    expect([attack(30, '×'), attack(90), attack(null)].map(formatDamage)).toEqual(['30×', '90', ''])
  })
})
