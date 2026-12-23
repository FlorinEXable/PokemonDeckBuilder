import { basicEnergyType } from '../cards/normalize'
import { DAMAGE_PER_COUNTER, type WeaknessChange } from '../damage'

/**
 * A position of two players, and its changes. Nothing here changes a board: every step returns a new
 * one, or the same one when there is nothing to change. A board holds only what JSON can hold.
 *
 * It keeps to the rules that describe a position, but not to those about how it is reached: any
 * Pokémon can be put anywhere, and any number of cards can be attached.
 */

export const SIDES = ['opponent', 'you'] as const
export type SideName = (typeof SIDES)[number]
export const otherSide = (side: SideName): SideName => (side === 'you' ? 'opponent' : 'you')

export const CONDITIONS = ['Poisoned', 'Burned', 'Asleep', 'Paralyzed', 'Confused'] as const
export type Condition = (typeof CONDITIONS)[number]
/** These replace each other. See GAME_RULES.md section 8. */
const EXCLUSIVE: readonly Condition[] = ['Asleep', 'Paralyzed', 'Confused']

export const BENCH_SIZE = 5
/** Area Zero Underdepths allows 8. */
export const MAX_BENCH_SIZE = 8
/** More damage counters than any Pokémon can have. */
export const MAX_COUNTERS = 99
export const MAX_NUMBER = 60

/** Enough to show a card that has left the card data. */
export interface BoardCard {
  id: string
  name: string
  /** See CARD_KINDS. Empty when it was not in the card data. */
  kind: string
  setName: string
  number: string
}

export interface BoardDeckCard extends BoardCard {
  count: number
  /** Every name it evolves from. */
  earlierStages: string[]
}

/** A copy of a card list, so that the board does not change with the deck. */
export interface BoardDeck {
  /** Whether it is a deck of the user or an opposing deck. */
  source: 'deck' | 'opponent'
  id: number
  /** ISO date and time. A new deck can get the id of a deleted one, but not its date. */
  createdAt: string
  name: string
  cards: BoardDeckCard[]
}

export interface BoardPokemon {
  /** Different for every Pokémon on the board, and kept when it moves or evolves. */
  key: number
  card: BoardCard
  /** One entry per card, in the order they were attached. */
  energy: BoardCard[]
  tools: BoardCard[]
  /** Damage counters. */
  counters: number
  /** Only on the Active Pokémon. */
  conditions: Condition[]
}

export interface BoardSide {
  deck: BoardDeck | null
  active: BoardPokemon | null
  bench: BoardPokemon[]
  benchSize: number
  prizes: number
  hand: number
  /** One entry per card. */
  discard: BoardCard[]
  /** The Trainers played this turn, one entry per card. */
  played: BoardCard[]
  /** The opposing Benched Pokémon that the attacks of this side hit. Null for the Active Pokémon. */
  target: number | null
}

/** What the user says that a text does to the attacks. Amounts are kept as typed. */
export type TextEffect =
  | { kind: 'attacker' | 'target' | 'hp'; amount: string }
  | { kind: 'weakness'; change: WeaknessChange }
  | { kind: 'prevents' }
  /** It does nothing to these attacks. */
  | { kind: 'none' }

/** What the user enters for one attack. Amounts are kept as typed. */
export interface AttackEntry {
  /** Null for the printed damage. */
  baseDamage: string | null
  /** Damage counters it puts on the target, besides its damage. */
  counters: string
  ignoresWeakness: boolean
  ignoresResistance: boolean
  ignoresTargetEffects: boolean
  /** Whether the fields above hold everything that its text does to the damage. */
  complete: boolean
  /** What the board does not hold, such as the number of heads. By the keys of attackTexts.ts. */
  answers: Record<string, string>
}

export const NEW_ATTACK_ENTRY: AttackEntry = {
  baseDamage: null,
  counters: '',
  ignoresWeakness: false,
  ignoresResistance: false,
  ignoresTargetEffects: false,
  complete: false,
  answers: {},
}

export interface Board {
  sides: Record<SideName, BoardSide>
  stadium: BoardCard | null
  /** Whose turn it is. */
  turn: SideName
  /** Whether it is the first turn of the game. */
  firstTurn: boolean
  nextKey: number
  /** What the user entered for texts, by the keys that attacks.ts makes. */
  effects: Record<string, TextEffect>
  /** The keys of texts that never change damage, according to the user. */
  harmless: string[]
  attacks: Record<string, AttackEntry>
}

const NEW_SIDE: BoardSide = {
  deck: null,
  active: null,
  bench: [],
  benchSize: BENCH_SIZE,
  prizes: 6,
  hand: 7,
  discard: [],
  played: [],
  target: null,
}

export const NEW_BOARD: Board = {
  sides: { opponent: NEW_SIDE, you: NEW_SIDE },
  stadium: null,
  turn: 'you',
  firstTurn: false,
  nextKey: 1,
  effects: {},
  harmless: [],
  attacks: {},
}

/** The Active Pokémon first. */
export const pokemonOf = ({ active, bench }: BoardSide): BoardPokemon[] =>
  active ? [active, ...bench] : bench

export function findPokemon(
  board: Board,
  key: number,
): { side: SideName; pokemon: BoardPokemon; isActive: boolean } | undefined {
  for (const side of SIDES) {
    const pokemon = pokemonOf(board.sides[side]).find((other) => other.key === key)
    if (pokemon) return { side, pokemon, isActive: board.sides[side].active === pokemon }
  }
  return undefined
}

/** The Pokémon that the attacks of a side hit. */
export function findTarget(
  board: Board,
  side: SideName,
): { pokemon: BoardPokemon | null; onBench: boolean } {
  const { active, bench } = board.sides[otherSide(side)]
  const chosen = bench.find(({ key }) => key === board.sides[side].target)
  return chosen ? { pokemon: chosen, onBench: true } : { pokemon: active, onBench: false }
}

/** Every different card whose text can matter: all cards in play, and the Trainers played this turn. */
export function cardsInPlay(board: Board): BoardCard[] {
  const cards = SIDES.flatMap((side) => [
    ...pokemonOf(board.sides[side]).flatMap(({ card, energy, tools }) => [
      card,
      ...energy,
      ...tools,
    ]),
    ...board.sides[side].played,
  ])
  if (board.stadium) cards.push(board.stadium)
  return [...new Map(cards.map((card) => [card.id, card])).values()]
}

/** Those in play and in the discard piles, because some attacks count the discarded cards. */
export const cardsOnBoard = (board: Board): BoardCard[] => [
  ...new Map(
    [...cardsInPlay(board), ...SIDES.flatMap((side) => board.sides[side].discard)].map((card) => [
      card.id,
      card,
    ]),
  ).values(),
]

/** Every printing of a Basic Energy is the same card. */
const copyKey = ({ id, name }: BoardCard) => basicEnergyType(name) ?? id

/** The cards of a side that are used more often than its deck has them. Empty without a deck. */
export function findExtraCopies(
  side: BoardSide,
): { card: BoardCard; used: number; inDeck: number }[] {
  if (!side.deck) return []
  const used = new Map<string, { card: BoardCard; used: number }>()
  const all = [
    ...pokemonOf(side).flatMap(({ card, energy, tools }) => [card, ...energy, ...tools]),
    ...side.discard,
    ...side.played,
  ]
  for (const card of all) {
    const key = copyKey(card)
    used.set(key, { card, used: (used.get(key)?.used ?? 0) + 1 })
  }
  const counts = new Map<string, number>()
  for (const card of side.deck.cards) {
    const key = copyKey(card)
    counts.set(key, (counts.get(key) ?? 0) + card.count)
  }
  return [...used.values()]
    .map((entry) => ({ ...entry, inDeck: counts.get(copyKey(entry.card)) ?? 0 }))
    .filter(({ used, inDeck }) => used > inDeck)
}

function changeSide(board: Board, side: SideName, changes: Partial<BoardSide>): Board {
  const before = board.sides[side]
  const same = (Object.keys(changes) as (keyof BoardSide)[]).every(
    (key) => changes[key] === before[key],
  )
  return same ? board : { ...board, sides: { ...board.sides, [side]: { ...before, ...changes } } }
}

function changePokemon(
  board: Board,
  key: number,
  change: (pokemon: BoardPokemon) => Partial<BoardPokemon>,
): Board {
  const found = findPokemon(board, key)
  if (!found) return board
  const { side, pokemon, isActive } = found
  const next = { ...pokemon, ...change(pokemon) }
  if (isActive) return changeSide(board, side, { active: next })
  return changeSide(board, side, {
    bench: board.sides[side].bench.map((other) => (other === pokemon ? next : other)),
  })
}

/** Cards that are on the board stay there. */
export const setDeck = (board: Board, side: SideName, deck: BoardDeck | null): Board =>
  changeSide(board, side, { deck })

/** Removes everything from one side, except its deck. */
export const clearSide = (board: Board, side: SideName): Board =>
  changeSide(board, side, { ...NEW_SIDE, deck: board.sides[side].deck })

/** Puts a Pokémon in an empty Active Spot or a free place on the Bench. */
export function addPokemon(
  board: Board,
  side: SideName,
  place: 'active' | 'bench',
  card: BoardCard,
): Board {
  const { active, bench, benchSize } = board.sides[side]
  if (place === 'active' ? active : bench.length >= benchSize) return board
  const pokemon: BoardPokemon = {
    key: board.nextKey,
    card,
    energy: [],
    tools: [],
    counters: 0,
    conditions: [],
  }
  const changes = place === 'active' ? { active: pokemon } : { bench: [...bench, pokemon] }
  return { ...changeSide(board, side, changes), nextKey: board.nextKey + 1 }
}

/** Puts another card on a Pokémon. What is attached and its damage stay, its conditions end. */
export const evolvePokemon = (board: Board, key: number, card: BoardCard): Board =>
  changePokemon(board, key, () => ({ card, conditions: [] }))

/** Removes it with everything attached. */
export function removePokemon(board: Board, key: number): Board {
  const found = findPokemon(board, key)
  if (!found) return board
  const { side, isActive } = found
  if (isActive) return changeSide(board, side, { active: null })
  return changeSide(board, side, {
    bench: board.sides[side].bench.filter((pokemon) => pokemon.key !== key),
  })
}

/** Swaps a Benched Pokémon with the Active one, if there is one. */
export function moveToActive(board: Board, key: number): Board {
  const found = findPokemon(board, key)
  if (!found || found.isActive) return board
  const { active, bench } = board.sides[found.side]
  const rested = active && { ...active, conditions: [] }
  const moved = changeSide(board, found.side, {
    active: found.pokemon,
    bench: bench.flatMap((other) => (other !== found.pokemon ? [other] : rested ? [rested] : [])),
  })
  // Otherwise it would be the target again when it returns to the Bench.
  const other = otherSide(found.side)
  return moved.sides[other].target === key ? setTarget(moved, other, null) : moved
}

/** Leaves the Active Spot empty. Does nothing when the Bench is full. */
export function moveToBench(board: Board, key: number): Board {
  const found = findPokemon(board, key)
  if (!found?.isActive) return board
  const { bench, benchSize } = board.sides[found.side]
  if (bench.length >= benchSize) return board
  return changeSide(board, found.side, {
    active: null,
    bench: [...bench, { ...found.pokemon, conditions: [] }],
  })
}

export function setCounters(board: Board, key: number, counters: number): Board {
  const next = limit(counters, MAX_COUNTERS)
  if (findPokemon(board, key)?.pokemon.counters === next) return board
  return changePokemon(board, key, () => ({ counters: next }))
}

/** Puts the damage of an attack on a Pokémon. It stays in play, also when it has no HP left. */
export function applyDamage(board: Board, key: number, damage: number): Board {
  const counters = findPokemon(board, key)?.pokemon.counters ?? 0
  return setCounters(board, key, counters + damage / DAMAGE_PER_COUNTER)
}

/** Puts a Special Condition on the Active Pokémon, or takes it away. */
export function toggleCondition(board: Board, key: number, condition: Condition): Board {
  if (!findPokemon(board, key)?.isActive) return board
  return changePokemon(board, key, ({ conditions }) => {
    if (conditions.includes(condition)) {
      return { conditions: conditions.filter((other) => other !== condition) }
    }
    const replaced = EXCLUSIVE.includes(condition) ? EXCLUSIVE : []
    const next = [...conditions.filter((other) => !replaced.includes(other)), condition]
    return { conditions: CONDITIONS.filter((other) => next.includes(other)) }
  })
}

export const attach = (
  board: Board,
  key: number,
  kind: 'energy' | 'tools',
  card: BoardCard,
): Board => changePokemon(board, key, (pokemon) => ({ [kind]: [...pokemon[kind], card] }))

/** Removes one copy. */
export const detach = (
  board: Board,
  key: number,
  kind: 'energy' | 'tools',
  cardId: string,
): Board => changePokemon(board, key, (pokemon) => ({ [kind]: without(pokemon[kind], cardId) }))

/** Takes the Tools off a Pokémon, and its Special Energy too if `energy` is true. */
export function strip(board: Board, key: number, energy: boolean): Board {
  const pokemon = findPokemon(board, key)?.pokemon
  if (!pokemon) return board
  const left = energy ? pokemon.energy.filter(({ name }) => basicEnergyType(name)) : pokemon.energy
  if (!pokemon.tools.length && left.length === pokemon.energy.length) return board
  return changePokemon(board, key, () => ({ tools: [], energy: left }))
}

export const addToPile = (
  board: Board,
  side: SideName,
  pile: 'discard' | 'played',
  card: BoardCard,
): Board => changeSide(board, side, { [pile]: [...board.sides[side][pile], card] })

/** Removes one copy. */
export const removeFromPile = (
  board: Board,
  side: SideName,
  pile: 'discard' | 'played',
  cardId: string,
): Board => changeSide(board, side, { [pile]: without(board.sides[side][pile], cardId) })

export const setNumber = (
  board: Board,
  side: SideName,
  name: 'prizes' | 'hand',
  value: number,
): Board => changeSide(board, side, { [name]: limit(value, MAX_NUMBER) })

/** Never less than the Pokémon that are there. */
export const setBenchSize = (board: Board, side: SideName, size: number): Board =>
  changeSide(board, side, {
    benchSize: Math.max(
      BENCH_SIZE,
      board.sides[side].bench.length,
      Math.min(MAX_BENCH_SIZE, Math.trunc(size)),
    ),
  })

export const setTarget = (board: Board, side: SideName, target: number | null): Board =>
  changeSide(board, side, { target })

export const setStadium = (board: Board, stadium: BoardCard | null): Board =>
  stadium === board.stadium ? board : { ...board, stadium }

export const setTurn = (board: Board, turn: SideName): Board =>
  turn === board.turn ? board : { ...board, turn }

export const setFirstTurn = (board: Board, firstTurn: boolean): Board =>
  firstTurn === board.firstTurn ? board : { ...board, firstTurn }

/** Each player gets the place of the other, with everything entered for their attacks. */
export function swapSides(board: Board): Board {
  const { opponent, you } = board.sides
  const swapKeys = <T>(entries: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(entries).map(([key, entry]) => [
        // Every key starts with the side of the attacker. See attacks.ts.
        key.replace(/you|opponent/, (side) => otherSide(side as SideName)),
        entry,
      ]),
    )
  return {
    ...board,
    sides: { opponent: you, you: opponent },
    turn: otherSide(board.turn),
    effects: swapKeys(board.effects),
    attacks: swapKeys(board.attacks),
  }
}

/**
 * Whether two boards hold the same, so that nothing is lost when one replaces the other. `nextKey` also
 * counts Pokémon that were removed again, so it does not matter.
 */
export const isSameBoard = (a: Board, b: Board): boolean =>
  a === b || JSON.stringify({ ...a, nextKey: 0 }) === JSON.stringify({ ...b, nextKey: 0 })

export const setAttackEntry = (
  board: Board,
  key: string,
  changes: Partial<AttackEntry>,
): Board => ({
  ...board,
  attacks: {
    ...board.attacks,
    [key]: { ...NEW_ATTACK_ENTRY, ...board.attacks[key], ...changes },
  },
})

/** What a text does to one attacker and target. Null when the user takes back what they said. */
export function setTextEffect(
  board: Board,
  { key, textKey }: { key: string; textKey: string },
  effect: TextEffect | 'never' | null,
): Board {
  const effects = { ...board.effects }
  delete effects[key]
  const harmless = board.harmless.filter((other) => other !== textKey)
  if (effect === 'never') return { ...board, effects, harmless: [...harmless, textKey] }
  return { ...board, harmless, effects: effect ? { ...effects, [key]: effect } : effects }
}

function without(cards: BoardCard[], cardId: string): BoardCard[] {
  const last = cards.findLastIndex(({ id }) => id === cardId)
  return last < 0 ? cards : cards.toSpliced(last, 1)
}

const limit = (value: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(0, Math.trunc(value))) : 0
