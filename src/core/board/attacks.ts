import type { Attack, Card } from '../../shared/cards'
import { basicEnergyType } from '../cards/normalize'
import {
  calculateDamage,
  changeWeakness,
  DAMAGE_PER_COUNTER,
  formatDamage,
  hitsToKnockOut,
  isTera,
  parseAmount,
  printedDamage,
  type DamageStep,
  type NamedChange,
  type WeaknessChange,
} from '../damage'
import { countTexts, findTexts, type BoardText } from './texts'
import {
  findTarget,
  NEW_ATTACK_ENTRY,
  type AttackEntry,
  type Board,
  type BoardPokemon,
  type SideName,
} from './state'

/** Works out the attacks of an Active Pokémon. No text is understood: the user enters what it does. */

/** The stored cards by id. A card that left the card data is not there. */
export type Cards = ReadonlyMap<string, Card>

export interface AttackResult {
  /** For the entry of the user. */
  key: string
  attack: Attack
  /** The Tool that gives the attack to the Pokémon. Null for its own attacks. */
  from: string | null
  entry: AttackEntry
  outcome: AttackOutcome
  /** How many texts may change the outcome and are not counted, with that of the attack itself. */
  notCounted: number
  /** Why it may not be possible to attack now. */
  warnings: string[]
}

export type AttackOutcome =
  | {
      known: false
      /** What is missing. */
      problem: string
    }
  | {
      known: true
      /** Including the damage of the counters it puts on the target. */
      total: number
      /** Part of `total`. */
      counters: number
      steps: DamageStep[]
      /** Before the attack. Null when the card data has no HP. */
      remainingHp: number | null
      /** Null when it never Knocks Out. 0 when the target has no HP left before the attack. */
      hits: number | null
    }

export interface SideAttacks {
  attacker: BoardPokemon | null
  target: BoardPokemon | null
  onBench: boolean
  /** Every text in play besides those of the attacks. */
  texts: BoardText[]
  attacks: AttackResult[]
  /** Why there are no attacks. */
  problem: string | null
}

export function findAttacks(board: Board, side: SideName, cards: Cards): SideAttacks {
  const attacker = board.sides[side].active
  const { pokemon: target, onBench } = findTarget(board, side)
  const none = { attacker, target, onBench, texts: [], attacks: [] }
  if (!attacker) return { ...none, problem: 'There is no Active Pokémon.' }
  const card = cards.get(attacker.card.id)
  if (!card) return { ...none, problem: `${attacker.card.name} is no longer in the card data.` }

  // An amount counts for one attacker and one target, so another one of them starts without it.
  // `swapSides` needs the side at the start of every key.
  const pair = JSON.stringify([side, attacker.card.id, target?.card.id ?? null, onBench])
  const texts = findTexts(board, side, cards, pair)
  const all = [
    // Fossils have no attacks of their own.
    ...card.attacks.map((attack) => ({ attack, from: null })),
    ...attacker.tools.flatMap((tool) =>
      (cards.get(tool.id)?.attacks ?? []).map((attack) => ({ attack, from: tool.name })),
    ),
  ]
  const attacks = all.map(({ attack, from }, index): AttackResult => {
    const key = `${pair} ${index} ${attack.name}`
    const entry = board.attacks[key] ?? NEW_ATTACK_ENTRY
    return {
      key,
      attack,
      from,
      entry,
      outcome: workOut(attack, entry, texts, card, target, onBench, cards),
      notCounted: countTexts(texts) + (attack.effect && !entry.complete ? 1 : 0),
      warnings: findWarnings(attack, entry, attacker, onBench),
    }
  })
  return {
    attacker,
    target,
    onBench,
    texts,
    attacks,
    problem: attacks.length ? null : `${card.name} has no attacks.`,
  }
}

function workOut(
  attack: Attack,
  entry: AttackEntry,
  texts: readonly BoardText[],
  attacker: Card,
  target: BoardPokemon | null,
  onBench: boolean,
  cards: Cards,
): AttackOutcome {
  const unknown = (problem: string): AttackOutcome => ({ known: false, problem })
  if (!target) return unknown('There is no target.')
  const targetCard = cards.get(target.card.id)
  if (!targetCard) return unknown(`${target.card.name} is no longer in the card data.`)
  if (onBench && !attack.effect) return unknown('This attack can only hit the Active Pokémon.')

  const base = readBaseDamage(attack, entry)
  if (base === null) {
    return unknown(
      entry.baseDamage?.trim()
        ? 'Correct the base damage.'
        : `The card prints ${formatDamage(attack)}. Enter the base damage.`,
    )
  }
  const placed = parseAmount(entry.counters, { step: 1 })
  if (placed === null) return unknown('Correct the damage counters.')

  const changes = (kind: 'attacker' | 'target' | 'hp'): NamedChange[] =>
    texts.flatMap(({ source, effect }) => {
      if (effect?.kind !== kind) return []
      const amount = parseAmount(effect.amount, { signed: true })
      return amount ? [{ source, amount }] : []
    })
  const weaknesses = new Set(
    texts.flatMap(({ effect }): WeaknessChange[] =>
      effect?.kind === 'weakness' ? [effect.change] : [],
    ),
  )
  if (weaknesses.size > 1) return unknown('Two texts change the Weakness in different ways.')
  const [weakness] = weaknesses

  const types = pokemonTypes(attacker)
  if (types.length === 0) return unknown(`The card data has no type for ${attacker.name}.`)
  const tera = onBench && isTera(targetCard)
  const prevents = texts.find(({ effect }) => effect?.kind === 'prevents')?.source
  const result = calculateDamage({
    attackerTypes: types,
    weaknesses: weakness ? changeWeakness(types, weakness) : targetCard.weaknesses,
    resistances: targetCard.resistances,
    baseDamage: base,
    attackerEffects: changes('attacker'),
    targetEffects: changes('target'),
    preventedBy: tera
      ? 'Tera Pokémon on the Bench'
      : entry.ignoresTargetEffects
        ? null
        : (prevents ?? null),
    onBench,
    ignoresWeakness: entry.ignoresWeakness,
    ignoresResistance: entry.ignoresResistance,
    ignoresTargetEffects: entry.ignoresTargetEffects,
  })
  if (!result.known) return unknown(result.problem)

  const counters = placed * DAMAGE_PER_COUNTER
  const total = result.damage + counters
  const hp = pokemonHp(targetCard)
  const remainingHp =
    hp === null
      ? null
      : changes('hp').reduce((sum, { amount }) => sum + amount, hp) -
        target.counters * DAMAGE_PER_COUNTER
  return {
    known: true,
    total,
    counters,
    steps: result.steps,
    remainingHp,
    hits: remainingHp === null ? null : hitsToKnockOut(remainingHp, total),
  }
}

/** Null when the user must enter it, or entered something that is not damage. */
function readBaseDamage(attack: Attack, { baseDamage }: AttackEntry): number | null {
  if (baseDamage !== null) return baseDamage.trim() ? parseAmount(baseDamage) : null
  // A card that prints no damage does none, unless the user enters what its text does.
  if (attack.damage === null && attack.damageSymbol === null) return 0
  return printedDamage(attack)
}

/** An Item that is played as a Pokémon has its HP in the card data, but not its type. */
export const pokemonTypes = (card: Card): string[] =>
  card.category === 'Pokemon' ? card.types : ['Colorless']

/** An Item that is played as a Pokémon can have its HP only in its text. */
export function pokemonHp(card: Card): number | null {
  if (card.hp !== null) return card.hp
  const printed = /as if it were a (\d+)-HP Basic/.exec(card.effect ?? '')?.[1]
  return printed ? Number(printed) : null
}

function findWarnings(
  attack: Attack,
  entry: AttackEntry,
  { conditions, energy }: BoardPokemon,
  onBench: boolean,
): string[] {
  const warnings: string[] = []
  if (onBench && attack.effect && attack.damage !== null && entry.baseDamage === null) {
    warnings.push('The printed damage may be only for the Active Pokémon. Check the text.')
  }
  for (const condition of ['Asleep', 'Paralyzed'] as const) {
    if (conditions.includes(condition)) warnings.push(`${condition}, so it cannot attack.`)
  }
  if (conditions.includes('Confused')) {
    warnings.push(
      'Confused: flip a coin. On tails the attack fails and 3 damage counters go on this Pokémon.',
    )
  }
  const basic = energy.map(({ name }) => basicEnergyType(name))
  if (!canPay(attack.cost, basic)) {
    warnings.push(
      basic.includes(null)
        ? 'Its Basic Energy does not pay for this attack. Check what its Special Energy provides.'
        : 'Not enough Energy for the printed cost.',
    )
  }
  return warnings
}

/** Whether Basic Energy pays the printed cost. Null stands for Special Energy, which is not counted. */
function canPay(cost: readonly string[], energy: readonly (string | null)[]): boolean {
  const left = energy.filter((type) => type !== null)
  for (const type of cost) {
    if (type === 'Colorless') continue
    const index = left.indexOf(type)
    if (index < 0) return false
    left.splice(index, 1)
  }
  return left.length >= cost.filter((type) => type === 'Colorless').length
}
