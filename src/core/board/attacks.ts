import type { Attack, TypeModifier } from '../../shared/cards'
import {
  calculateDamage,
  changeWeakness,
  DAMAGE_PER_COUNTER,
  formatChange,
  formatDamage,
  hitsToKnockOut,
  isTera,
  parseAmount,
  printedDamage,
  type DamageStep,
  type NamedChange,
  type WeaknessChange,
} from '../damage'
import {
  findTarget,
  NEW_ATTACK_ENTRY,
  type AttackEntry,
  type Board,
  type BoardPokemon,
  type SideName,
} from './state'
import { countTexts, findTexts, type BoardText } from './texts'
import {
  applying,
  viewBoard,
  viewOf,
  type BoardView,
  type Cards,
  type PokemonView,
  type Source,
} from './view'

/**
 * Works out the attacks of an Active Pokémon. The texts of the other cards in play are read in
 * effects.ts. What the text of the attack itself does is entered by the user.
 */

export interface AttackResult {
  /** For the entry of the user. */
  key: string
  attack: Attack
  /** The Tool or the Benched Pokémon that gives the attack to the Pokémon. Null for its own attacks. */
  from: string | null
  /** One entry per Energy, with what other cards change. */
  cost: string[]
  /** The cards that change the cost, with how. */
  costChanges: string[]
  entry: AttackEntry
  outcome: AttackOutcome
  /** How many texts may change the outcome and are not counted, with that of the attack itself. */
  notCounted: number
  /** Why it may not be possible to attack now, and what a coin decides. */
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
      /** What prevents the counters that the user entered. */
      countersPreventedBy: string | null
      steps: DamageStep[]
      /** Before the attack. Null when the card data has no HP. */
      remainingHp: number | null
      /** Null when it never Knocks Out. 0 when the target has no HP left before the attack. */
      hits: number | null
      /** The card that leaves the target 10 HP when this attack would Knock it Out. */
      survivesBy: string | null
      /** What "Apply" puts on the target: `total`, or less when a card leaves it 10 HP. */
      applied: number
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
  /** What else the user must know about these attacks. */
  notes: string[]
}

/** What the cards in play do to every attack of one Pokémon against one target. */
interface PairEffects {
  attacker: NamedChange[]
  target: NamedChange[]
  /** One of them for the target, if a card changes it. More than one contradict each other. */
  weaknesses: string[]
  weaknessTimes: string | null
  preventedBy: string | null
  preventedFrom: NamedChange[]
  countersPreventedBy: string | null
  ignoresTargetEffects: boolean
  survivesBy: string | null
  coins: { source: string; heads: 'prevents' | 'survives' }[]
}

/** What a card leaves a Pokémon that would be Knocked Out. */
const SURVIVING_HP = 10

const energyCount = (count: number) => (count === 1 ? '1 Energy' : `${count} Energy`)

export function findAttacks(board: Board, side: SideName, cards: Cards): SideAttacks {
  const attacker = board.sides[side].active
  const { pokemon: target, onBench } = findTarget(board, side)
  const none = { attacker, target, onBench, texts: [], attacks: [], notes: [] }
  if (!attacker) return { ...none, problem: 'There is no Active Pokémon.' }
  const view = viewBoard(board, cards)
  const attacking = viewOf(view, attacker)!
  const { card } = attacking
  if (!card) return { ...none, problem: `${attacker.card.name} is no longer in the card data.` }
  const hit = viewOf(view, target)

  /** What each text does, to show beside it. */
  const counted = new Map<Source, string[]>()
  const say = (source: Source, what: string) => {
    const said = counted.get(source) ?? []
    if (!said.includes(what)) counted.set(source, [...said, what])
  }
  sayBoardEffects(view, attacking, hit, say)
  const effects = findPairEffects(view, attacking, hit, onBench, say)

  /** Why the Pokémon cannot use the attack of a Tool. */
  const findToolProblem = (id: string, name: string): string | null => {
    const [off] = applying(view, 'no tools')
    if (off) {
      return `${off.source.card.name}: Pokémon Tools have no effect, so it cannot use this attack.`
    }
    const wrong = applying(view, 'gives attack').some(
      ({ source, effect, place }) =>
        source.holder === attacking && source.card.id === id && !effect.by(attacking, place),
    )
    return wrong ? `${name} does not give its attack to this Pokémon. Read its text.` : null
  }
  for (const { source, effect, place } of applying(view, 'gives attack')) {
    if (source.holder === attacking && effect.by(attacking, place)) say(source, 'Gives its attack')
  }
  const all: { attack: Attack; from: string | null; toolProblem: string | null }[] = [
    // Fossils have no attacks of their own.
    ...card.attacks.map((attack) => ({ attack, from: null, toolProblem: null })),
    ...attacker.tools.flatMap((tool) =>
      (cards.get(tool.id)?.attacks ?? []).map((attack) => ({
        attack,
        from: tool.name,
        toolProblem: findToolProblem(tool.id, tool.name),
      })),
    ),
  ]
  if (
    applying(view, 'attacks of the Bench').some(({ effect, place }) => effect.by(attacking, place))
  ) {
    for (const benched of view.pokemon) {
      if (benched.side !== side || benched.isActive) continue
      for (const attack of benched.card?.attacks ?? []) {
        all.push({ attack, from: benched.name, toolProblem: null })
      }
    }
  }
  const costs = all.map(({ attack }) => findCost(view, attacking, attack, say))

  // An amount counts for one attacker and one target, so another one of them starts without it.
  // `swapSides` needs the side at the start of every key.
  const pair = JSON.stringify([side, attacker.card.id, target?.card.id ?? null, onBench])
  const texts = findTexts(view, side, target, counted, pair)
  const attacks = all.map(({ attack, from, toolProblem }, index): AttackResult => {
    const key = `${pair} ${index} ${attack.name}`
    const entry = board.attacks[key] ?? NEW_ATTACK_ENTRY
    const outcome = workOut(attack, entry, texts, effects, view, attacking, target, hit, onBench)
    const { cost, anyLess, changes } = costs[index]!
    return {
      key,
      attack,
      from,
      cost,
      costChanges: changes,
      entry,
      outcome,
      notCounted: countTexts(texts) + (attack.effect && !entry.complete ? 1 : 0),
      warnings: [
        ...(toolProblem ? [toolProblem] : []),
        ...findWarnings(attack, entry, view, attacking, onBench),
        ...findEnergyWarnings(cost, anyLess, attacking),
        ...findCoins(effects, entry, outcome),
      ],
    }
  })
  return {
    attacker,
    target,
    onBench,
    texts,
    attacks,
    problem: attacks.length ? null : `${card.name} has no attacks.`,
    notes: applying(view, 'earlier attacks').flatMap(({ source, effect, place }) =>
      effect.by(attacking, place) && attacking.stage !== 'Basic'
        ? [
            `${source.card.name}: it can also use the attacks of its earlier stages, not listed here.`,
          ]
        : [],
    ),
  }
}

/** Says what the texts do to the board: Abilities, types, Energy and HP. */
function sayBoardEffects(
  view: BoardView,
  attacker: PokemonView,
  target: PokemonView | undefined,
  say: (source: Source, what: string) => void,
): void {
  for (const source of view.sources) {
    if (source.read.effects.some(({ thisTurn }) => thisTurn) && view.board.turn !== source.side) {
      say(source, 'Counts only in the turn of the player who played it')
    }
  }
  for (const { source } of applying(view, 'no tools')) say(source, 'Pokémon Tools have no effect')
  for (const { source } of applying(view, 'no abilities')) {
    const names = view.sources
      .filter(({ kind, offBy }) => kind === 'ability' && offBy === source.card.name)
      .map(({ holder }) => holder!.name)
    if (names.length) say(source, `No Abilities: ${[...new Set(names)].join(', ')}`)
  }
  for (const { source, effect } of applying(view, 'types')) {
    say(source, `Its types are ${effect.types.join(' and ')}`)
  }
  for (const source of view.sources) {
    if (source.energy) say(source, `Provides ${energyCount(source.energy.length)}`)
  }
  for (const { source, effect, place } of applying(view, 'double energy')) {
    const cards = view.pokemon
      .filter((shown) => effect.on(shown, place))
      .flatMap(({ pokemon }) => pokemon.energy)
      .filter(({ name }) => name.includes(`${effect.type} Energy`) && name.startsWith('Basic '))
    if (cards.length) say(source, `Basic ${effect.type} Energy provides 2 Energy`)
  }
  for (const { source, effect, place } of applying(view, 'hp')) {
    const amount = effect.amount(place)
    if (!amount) continue
    if (target && effect.on(target, place)) say(source, `${formatChange(amount)} HP for the target`)
    else if (effect.on(attacker, place)) say(source, `${formatChange(amount)} HP for the attacker`)
  }
}

function findPairEffects(
  view: BoardView,
  attacker: PokemonView,
  target: PokemonView | undefined,
  onBench: boolean,
  say: (source: Source, what: string) => void,
): PairEffects {
  const found: PairEffects = {
    attacker: [],
    target: [],
    weaknesses: [],
    weaknessTimes: null,
    preventedBy: null,
    preventedFrom: [],
    countersPreventedBy: null,
    ignoresTargetEffects: false,
    survivesBy: null,
    coins: [],
  }
  if (!target) return found
  for (const { source, effect, place } of applying(view, 'attacker')) {
    if (!effect.by(attacker, place) || (effect.to && (onBench || !effect.to(target)))) continue
    const amount = effect.amount(place)
    if (!amount) continue
    found.attacker.push({ source: source.card.name, amount })
    say(source, `${formatChange(amount)} before Weakness`)
  }
  for (const { source, effect, place } of applying(view, 'target')) {
    if (!effect.on(target, place) || !effect.from(attacker)) continue
    found.target.push({ source: source.card.name, amount: effect.amount })
    say(source, `${formatChange(effect.amount)} after Resistance`)
  }
  for (const { source, effect, place } of applying(view, 'prevents')) {
    if (!effect.on(target, place) || !effect.from(attacker)) continue
    const { name } = source.card
    if (effect.atLeast) {
      found.preventedFrom.push({ source: name, amount: effect.atLeast })
      say(source, `Prevents ${effect.atLeast} damage or more`)
    } else if (effect.damage) {
      found.preventedBy ??= name
      say(source, 'Prevents all damage')
    }
    if (effect.effects) {
      found.countersPreventedBy ??= name
      say(source, 'Prevents damage counters placed by attacks')
    }
  }
  // Neither counts for damage to the Bench.
  if (!onBench) {
    for (const { source, effect, place } of applying(view, 'weakness')) {
      if (!effect.on(target, place)) continue
      if (!found.weaknesses.includes(effect.type)) found.weaknesses.push(effect.type)
      say(source, `Weakness of the target is ${effect.type} ×2`)
    }
    for (const { source, effect } of applying(view, 'weakness times')) {
      found.weaknessTimes = effect.value
      say(source, `Weakness counts as ${effect.value}`)
    }
    for (const { source, effect, place } of applying(view, 'ignores target effects')) {
      if (!effect.by(attacker, place)) continue
      found.ignoresTargetEffects = true
      say(source, 'Ignores effects on the target')
    }
  }
  for (const { source, effect, place } of applying(view, 'survives')) {
    if (!effect.on(target, place)) continue
    if (target.pokemon.counters > 0) continue
    found.survivesBy ??= source.card.name
    say(source, 'Keeps 10 HP when it would be Knocked Out')
  }
  for (const { source, effect, place } of applying(view, 'coin')) {
    if (!effect.on(target, place)) continue
    if (effect.heads === 'prevents' && found.ignoresTargetEffects) continue
    found.coins.push({ source: source.card.name, heads: effect.heads })
    say(source, 'A coin decides, see the attacks')
  }
  return found
}

function workOut(
  attack: Attack,
  entry: AttackEntry,
  texts: readonly BoardText[],
  effects: PairEffects,
  view: BoardView,
  attacker: PokemonView,
  target: BoardPokemon | null,
  hit: PokemonView | undefined,
  onBench: boolean,
): AttackOutcome {
  const unknown = (problem: string): AttackOutcome => ({ known: false, problem })
  if (!target || !hit) return unknown('There is no target.')
  const { card } = hit
  if (!card) return unknown(`${target.card.name} is no longer in the card data.`)
  if (onBench && !attack.effect) return unknown('This attack can only hit the Active Pokémon.')
  if (view.conflict.length) {
    return unknown(
      `These Abilities remove each other: ${view.conflict.join(', ')}. The rules must decide which works.`,
    )
  }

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

  /** What the user entered for texts that are not recognised. */
  const entered = (kind: 'attacker' | 'target' | 'hp'): NamedChange[] =>
    texts.flatMap(({ source, effect }) => {
      if (effect?.kind !== kind) return []
      const amount = parseAmount(effect.amount, { signed: true })
      return amount ? [{ source, amount }] : []
    })
  const { types } = attacker
  if (types.length === 0) return unknown(`The card data has no type for ${attacker.name}.`)
  const weaknesses = findWeaknesses(texts, effects, types, card.weaknesses)
  if (!weaknesses) return unknown('Two texts change the Weakness in different ways.')

  const ignoresTargetEffects = entry.ignoresTargetEffects || effects.ignoresTargetEffects
  const prevents = texts.find(({ effect }) => effect?.kind === 'prevents')?.source
  const result = calculateDamage({
    attackerTypes: types,
    weaknesses,
    resistances: card.resistances,
    baseDamage: base,
    attackerEffects: [...effects.attacker, ...entered('attacker')],
    targetEffects: [...effects.target, ...entered('target')],
    preventedBy:
      onBench && isTera(card)
        ? 'Tera Pokémon on the Bench'
        : ignoresTargetEffects
          ? null
          : (effects.preventedBy ?? prevents ?? null),
    preventedFrom: ignoresTargetEffects ? [] : effects.preventedFrom,
    onBench,
    ignoresWeakness: entry.ignoresWeakness,
    ignoresResistance: entry.ignoresResistance,
    ignoresTargetEffects,
  })
  if (!result.known) return unknown(result.problem)

  const countersPreventedBy = placed ? effects.countersPreventedBy : null
  const counters = countersPreventedBy ? 0 : placed * DAMAGE_PER_COUNTER
  const total = result.damage + counters
  const remainingHp =
    hit.hp === null
      ? null
      : entered('hp').reduce((sum, { amount }) => sum + amount, hit.hp) -
        target.counters * DAMAGE_PER_COUNTER
  // Only damage leaves it 10 HP. The counters come after that.
  const survives =
    effects.survivesBy !== null &&
    remainingHp !== null &&
    remainingHp > 0 &&
    result.damage >= remainingHp &&
    counters < DAMAGE_PER_COUNTER
  const hits = remainingHp === null ? null : hitsToKnockOut(remainingHp, total)
  return {
    known: true,
    total,
    counters,
    countersPreventedBy,
    steps: result.steps,
    remainingHp,
    hits: survives ? 2 : hits,
    survivesBy: survives ? effects.survivesBy : null,
    applied: survives ? remainingHp - SURVIVING_HP : total,
  }
}

/** Null when two texts contradict each other. What the user entered replaces the rest. */
function findWeaknesses(
  texts: readonly BoardText[],
  effects: PairEffects,
  attackerTypes: readonly string[],
  printed: readonly TypeModifier[],
): readonly TypeModifier[] | null {
  const entered = new Set(
    texts.flatMap(({ effect }): WeaknessChange[] =>
      effect?.kind === 'weakness' ? [effect.change] : [],
    ),
  )
  if (entered.size > 1 || effects.weaknesses.length > 1) return null
  const [change] = entered
  if (change) return changeWeakness(attackerTypes, change)
  const [type] = effects.weaknesses
  const weaknesses = type ? [{ type, value: '×2' }] : printed
  const { weaknessTimes } = effects
  return weaknessTimes ? weaknesses.map(({ type }) => ({ type, value: weaknessTimes })) : weaknesses
}

/** Null when the user must enter it, or entered something that is not damage. */
function readBaseDamage(attack: Attack, { baseDamage }: AttackEntry): number | null {
  if (baseDamage !== null) return baseDamage.trim() ? parseAmount(baseDamage) : null
  // A card that prints no damage does none, unless the user enters what its text does.
  if (attack.damage === null && attack.damageSymbol === null) return 0
  return printedDamage(attack)
}

/** The cost with what other cards change. `anyLess` is how much Energy of any type is not needed. */
function findCost(
  view: BoardView,
  attacker: PokemonView,
  attack: Attack,
  say: (source: Source, what: string) => void,
): { cost: string[]; anyLess: number; changes: string[] } {
  const found = applying(view, 'cost').filter(
    ({ effect, place }) =>
      effect.by(attacker, place) && (effect.attack === null || effect.attack === attack.name),
  )
  let cost = attack.cost
  let more = 0
  let less = 0
  let anyLess = 0
  const changes: string[] = []
  const note = (source: Source, what: string) => {
    changes.push(`${source.card.name} (${what})`)
    say(source, `Cost of ${attack.name}: ${what}`)
  }
  for (const { source, effect, place } of found) {
    const { change } = effect
    if (change.kind === 'becomes') {
      cost = change.cost
      note(source, `becomes ${change.cost.join(', ')}`)
    } else if (change.kind === 'any less') {
      anyLess += change.count
      note(source, `−${change.count} of any type`)
    } else if (change.kind !== 'ignore') {
      const count = change.colorless(place)
      if (!count) continue
      if (change.kind === 'more') more += count
      else less += count
      note(source, `${formatChange(change.kind === 'more' ? count : -count)} Colorless`)
    }
  }
  cost = [...cost, ...Array.from({ length: more }, () => 'Colorless')]
  // Energy of a type stays, however much less Colorless it costs.
  for (; less > 0 && cost.includes('Colorless'); less--) {
    cost = cost.toSpliced(cost.lastIndexOf('Colorless'), 1)
  }
  for (const { source, effect } of found) {
    const { change } = effect
    if (change.kind !== 'ignore') continue
    cost = change.colorlessOnly ? cost.filter((type) => type !== 'Colorless') : []
    note(source, change.colorlessOnly ? 'no Colorless' : 'free')
  }
  return { cost, anyLess, changes }
}

function findWarnings(
  attack: Attack,
  entry: AttackEntry,
  view: BoardView,
  attacker: PokemonView,
  onBench: boolean,
): string[] {
  const { conditions } = attacker.pokemon
  const { board } = view
  const warnings: string[] = []
  const applies = (kind: 'cannot attack' | 'first turn' | 'attacks twice') =>
    applying(view, kind).filter(({ effect, place }) => effect.by(attacker, place))
  if (onBench && attack.effect && attack.damage !== null && entry.baseDamage === null) {
    warnings.push('The printed damage may be only for the Active Pokémon. Check the text.')
  }
  if (board.firstTurn && board.turn === attacker.side && !applies('first turn').length) {
    warnings.push('The player who goes first cannot attack on their first turn.')
  }
  for (const { source } of applies('cannot attack')) {
    warnings.push(`${source.title}: it cannot attack now.`)
  }
  for (const condition of ['Asleep', 'Paralyzed'] as const) {
    if (conditions.includes(condition)) warnings.push(`${condition}, so it cannot attack.`)
  }
  if (conditions.includes('Confused')) {
    warnings.push(
      'Confused: flip a coin. On tails the attack fails and 3 damage counters go on this Pokémon.',
    )
  }
  for (const { source } of applies('attacks twice')) {
    warnings.push(`${source.title}: it may attack twice. This is the damage of one attack.`)
  }
  return warnings
}

function findEnergyWarnings(
  cost: readonly string[],
  anyLess: number,
  { energy, energyUnknown }: PokemonView,
): string[] {
  if (countPaid(cost, energy) >= cost.length - anyLess) return []
  return [
    energyUnknown
      ? 'Not enough Energy without its Special Energy. Check what that provides.'
      : 'Not enough Energy for the cost.',
  ]
}

/** How many Energy of the cost can be paid, when each Energy pays for one of them. */
function countPaid(cost: readonly string[], energy: readonly (readonly string[])[]): number {
  /** Which part of the cost each Energy pays for. */
  const paysFor = new Map<number, number>()
  const pay = (part: number, tried: Set<number>): boolean =>
    energy.some((types, index) => {
      if (tried.has(index)) return false
      if (cost[part] !== 'Colorless' && !types.includes(cost[part]!)) return false
      tried.add(index)
      const other = paysFor.get(index)
      // An Energy that pays for something else is free when another one can take its place.
      if (other !== undefined && !pay(other, tried)) return false
      paysFor.set(index, part)
      return true
    })
  return cost.filter((_, part) => pay(part, new Set())).length
}

/** The number is that of tails, so the user must know about the coin. */
function findCoins(
  { coins }: PairEffects,
  { ignoresTargetEffects }: AttackEntry,
  outcome: AttackOutcome,
): string[] {
  if (!outcome.known || outcome.total === 0) return []
  return coins.flatMap(({ source, heads }) => {
    if (heads === 'prevents') {
      return ignoresTargetEffects
        ? []
        : [`${source}: flip a coin. On heads the damage is prevented.`]
    }
    if (outcome.hits !== 1) return []
    return [`${source}: flip a coin. On heads it is not Knocked Out, and keeps 10 HP.`]
  })
}
