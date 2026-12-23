import type { Attack, Card, TypeModifier } from '../shared/cards'

/**
 * The damage of one attack, in the order of GAME_RULES.md section 7. Card text is not worked out here:
 * what it changes must be part of the input.
 */

export const DAMAGE_PER_COUNTER = 10

/** An effect that adds damage, or takes it away when `amount` is negative. */
export interface NamedChange {
  /** The card it comes from. Null when that is not known. */
  source: string | null
  amount: number
}

export interface DamageInput {
  attackerTypes: readonly string[]
  weaknesses: readonly TypeModifier[]
  resistances: readonly TypeModifier[]
  /** With everything that the attack's own text adds or multiplies. */
  baseDamage: number
  /** Such as those of its Tool. The amounts are added up. */
  attackerEffects: readonly NamedChange[]
  targetEffects: readonly NamedChange[]
  /** What prevents all damage to the target. Null when nothing does, or when the attack ignores it. */
  preventedBy: string | null
  /** What prevents the damage when it would be at least `amount`. */
  preventedFrom?: readonly NamedChange[]
  onBench: boolean
  ignoresWeakness: boolean
  ignoresResistance: boolean
  ignoresTargetEffects: boolean
}

export interface DamageStep {
  name:
    | 'Base damage'
    | 'Effects on the attacker'
    | 'Weakness'
    | 'Resistance'
    | 'Effects on the target'
    | 'Prevented'
  /** What the step does, or why it does nothing. */
  change: string
  /** The damage after this step. */
  damage: number
}

export type DamageResult =
  | { known: true; damage: number; steps: DamageStep[] }
  | {
      known: false
      /** Why the damage cannot be calculated. */
      problem: string
    }

export function calculateDamage(input: DamageInput): DamageResult {
  const steps: DamageStep[] = []
  let damage = input.baseDamage
  const add = (name: DamageStep['name'], change: string) => steps.push({ name, change, damage })
  add('Base damage', String(damage))

  const applyEffects = (name: DamageStep['name'], effects: readonly NamedChange[]) => {
    if (effects.length === 0) return add(name, 'None')
    damage = effects.reduce((sum, { amount }) => sum + amount, damage)
    damage = Math.max(0, damage)
    const describe = ({ source, amount }: NamedChange) =>
      source === null ? formatChange(amount) : `${formatChange(amount)} ${source}`
    add(name, effects.map(describe).join(', '))
  }

  /** Returns what is wrong with the card data, if anything is. */
  const applyType = (
    name: 'Weakness' | 'Resistance',
    values: readonly TypeModifier[],
    ignored: boolean,
  ): string | undefined => {
    if (input.onBench) return void add(name, 'Not applied on the Bench')
    if (ignored) return void add(name, 'Ignored by this attack')
    const matching = values.filter(({ type }) => input.attackerTypes.includes(type))
    if (matching.length === 0) {
      return void add(name, values.length ? 'Another type' : 'None')
    }
    if (matching.length > 1) return `The target has more than one ${name} to this attacker.`
    const { type, value } = matching[0]!
    const changed = applyModifier(damage, value)
    if (changed === null) return `The ${name} of the target has no value that the app can read.`
    damage = changed
    add(name, `${type} ${value!.replace('-', '−')}`)
  }

  const stages = [
    () => applyEffects('Effects on the attacker', input.attackerEffects),
    () => applyType('Weakness', input.weaknesses, input.ignoresWeakness),
    () => applyType('Resistance', input.resistances, input.ignoresResistance),
    () =>
      input.ignoresTargetEffects
        ? add('Effects on the target', 'Ignored by this attack')
        : applyEffects('Effects on the target', input.targetEffects),
    () => {
      const limit = input.preventedFrom?.find(({ amount }) => damage >= amount)
      const by =
        input.preventedBy ?? (limit && `${limit.source}, for ${limit.amount} damage or more`)
      if (by === undefined) return
      damage = 0
      add('Prevented', by)
    },
  ]
  for (const stage of stages) {
    // An attack that does no damage gets none from later steps.
    if (damage === 0) break
    const problem = stage()
    if (typeof problem === 'string') return { known: false, problem }
  }
  return { known: true, damage, steps }
}

/** What a card can make of the Weakness of the target. */
export const WEAKNESS_CHANGES = ['None', '×2', '×3', '×4'] as const
export type WeaknessChange = (typeof WEAKNESS_CHANGES)[number]

/** The Weakness to use when a card changed it. An amount counts for the attacker, whatever its type. */
export function changeWeakness(
  attackerTypes: readonly string[],
  change: WeaknessChange,
): TypeModifier[] {
  return change === 'None' ? [] : attackerTypes.slice(0, 1).map((type) => ({ type, value: change }))
}

/** Null when the value cannot be read. */
function applyModifier(damage: number, value: string | null): number | null {
  const match = /^([×+-])(\d+)$/.exec(value ?? '')
  if (!match) return null
  const amount = Number(match[2])
  if (match[1] === '×') return damage * amount
  return Math.max(0, damage + (match[1] === '+' ? amount : -amount))
}

/**
 * Reads a typed amount, or returns null when it is not a multiple of `step`. An empty field is 0.
 * Only `signed` amounts can be below 0.
 */
export function parseAmount(
  text: string,
  { step = DAMAGE_PER_COUNTER, signed = false } = {},
): number | null {
  const clean = text.trim().replace('−', '-')
  if (!clean) return 0
  if (!/^[+-]?\d{1,4}$/.test(clean)) return null
  // Adding 0 turns -0 into 0.
  const amount = Number(clean) + 0
  return amount % step !== 0 || (amount < 0 && !signed) ? null : amount
}

/** With a sign, such as +30 or −30. */
export const formatChange = (change: number) => (change < 0 ? `−${Math.abs(change)}` : `+${change}`)

/** How often the same damage must be done to Knock Out. Null when it never does. */
export function hitsToKnockOut(remainingHp: number, damage: number): number | null {
  if (remainingHp <= 0) return 0
  return damage > 0 ? Math.ceil(remainingHp / damage) : null
}

/** The base damage, if the card prints a plain number. Null when it must come from the player. */
export const printedDamage = (attack: Attack) =>
  attack.damageSymbol === null ? attack.damage : null

/** As printed, such as "30×". Empty when the card prints no damage. */
export const formatDamage = ({ damage, damageSymbol }: Attack) =>
  `${damage ?? ''}${damageSymbol ?? ''}`

/**
 * How the damage of an attack that counts something is worked out: from `start`, an amount is added or
 * taken away for each thing counted. With "×", the card prints that amount, so nothing comes before it.
 */
export function countingStart({ damage, damageSymbol }: Attack) {
  return {
    start: damageSymbol === '×' ? 0 : (damage ?? 0),
    less: damageSymbol === '-',
    each: damageSymbol === '×' ? damage : null,
  }
}

/** Null while an amount is missing or cannot be read. */
export function workOutDamage(attack: Attack, each: string, count: string): number | null {
  const amount = each.trim() ? parseAmount(each) : null
  const times = count.trim() ? parseAmount(count, { step: 1 }) : null
  if (amount === null || times === null) return null
  const { start, less } = countingStart(attack)
  return Math.max(0, start + (less ? -1 : 1) * amount * times)
}

/** Whether the text counts Energy, and not Energy cards. One card can provide more than one Energy. */
export const countsEnergy = (attack: Attack) =>
  /for each (?:\{\w\} )?Energy (?:and each \{\w\} Energy )?attached/i.test(attack.effect ?? '')

/** Whether coins are flipped for the things counted, so that the damage counts the heads. */
export const flipsForEach = (attack: Attack) => /flip a coin for each/i.test(attack.effect ?? '')

/** Whether the text says that Weakness, Resistance or effects do not count for this attack. */
export const mentionsIgnoring = (attack: Attack) =>
  /damage isn['’]t affected by/i.test(attack.effect ?? '')

/** The card data lacks the printed rule that Tera Pokémon take no damage from attacks on the Bench. */
export const isTera = (card: Pick<Card, 'tags'>) => card.tags.includes('Tera')
