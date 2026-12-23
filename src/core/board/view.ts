import type { Ability, Card } from '../../shared/cards'
import { basicEnergyType } from '../cards/normalize'
import { readText, type Effect, type Place, type ReadText, type TextKind } from './effects'
import {
  pokemonOf,
  SIDES,
  type Board,
  type BoardCard,
  type BoardPokemon,
  type SideName,
} from './state'

/** The board with what its cards say: which Abilities work, and the types, Energy and HP they give. */

/** The stored cards by id. A card that left the card data is not there. */
export type Cards = ReadonlyMap<string, Card>

export interface PokemonView {
  pokemon: BoardPokemon
  side: SideName
  isActive: boolean
  name: string
  /** Undefined when it left the card data. */
  card: Card | undefined
  types: string[]
  stage: string | null
  tags: readonly string[]
  /** Those that work. */
  abilities: Ability[]
  /** The Energy provided, each with the types it can be. */
  energy: string[][]
  /** The attached Energy cards, each with what it provides. */
  energyCards: { card: BoardCard; provides: string[][] }[]
  /** Whether a card is attached of which nobody knows what it provides. */
  energyUnknown: boolean
  hasSpecialEnergy: boolean
  /** Without the damage on it. Null when the card data has no HP. */
  hp: number | null
}

/** One text on one card on the board. */
export interface Source {
  kind: TextKind
  /** Null for the Stadium. */
  side: SideName | null
  /** The Pokémon it is on. */
  holder: PokemonView | null
  card: BoardCard
  /** The name of the Ability, if it is one. */
  title: string | null
  /** Null when the card data does not have it. */
  text: string | null
  read: ReadText
  /** The card that takes its effect away, if one does. */
  offBy: string | null
  /** What a Special Energy provides now, each with the types it can be. Null for other cards. */
  energy: string[][] | null
}

export interface BoardView {
  board: Board
  cards: Cards
  pokemon: PokemonView[]
  sources: Source[]
  /** The Abilities that remove each other, so that nobody knows which ones work. */
  conflict: string[]
}

const UNKNOWN: ReadText = { effects: [], unique: false, rest: '' }

export function viewBoard(board: Board, cards: Cards): BoardView {
  const pokemon = SIDES.flatMap((side) =>
    pokemonOf(board.sides[side]).map((shown): PokemonView => {
      const card = cards.get(shown.card.id)
      return {
        pokemon: shown,
        side,
        isActive: board.sides[side].active === shown,
        name: shown.card.name,
        card,
        types: card ? pokemonTypes(card) : [],
        // An Item that is played as a Pokémon is a Basic one.
        stage: card ? (card.category === 'Pokemon' ? card.stage : 'Basic') : null,
        tags: card?.tags ?? [],
        abilities: card?.abilities ?? [],
        energy: [],
        energyCards: [],
        energyUnknown: false,
        hasSpecialEnergy: shown.energy.some(({ name }) => !basicEnergyType(name)),
        hp: card ? pokemonHp(card) : null,
      }
    }),
  )
  const view: BoardView = { board, cards, pokemon, sources: [], conflict: [] }
  view.sources = findSources(view, cards)

  for (const { source } of applying(view, 'no tools')) {
    for (const tool of view.sources) if (tool.kind === 'tool') tool.offBy = source.card.name
  }
  removeAbilities(view)
  for (const { source, effect } of applying(view, 'types')) source.holder!.types = effect.types
  addEnergy(view)
  for (const shown of pokemon) {
    if (shown.hp === null) continue
    for (const { effect, place } of applying(view, 'hp')) {
      if (effect.on(shown, place)) shown.hp += effect.amount(place)
    }
  }
  return view
}

/** An Item that is played as a Pokémon has its HP in the card data, but not its type. */
export const pokemonTypes = (card: Card): string[] =>
  card.category === 'Pokemon' ? card.types : ['Colorless']

/** As printed. An Item that is played as a Pokémon can have its HP only in its text. */
export function pokemonHp(card: Card): number | null {
  if (card.hp !== null) return card.hp
  const printed = /as if it were a (\d+)-HP Basic/.exec(card.effect ?? '')?.[1]
  return printed ? Number(printed) : null
}

function findSources({ board, pokemon }: BoardView, cards: Cards): Source[] {
  const sources: Source[] = []
  const add = (
    kind: TextKind,
    card: BoardCard,
    title: string | null,
    text: string | null,
    side: SideName | null,
    holder: PokemonView | null = null,
  ) => {
    const read = text ? readText(text, kind) : UNKNOWN
    sources.push({ kind, side, holder, card, title, text, read, offBy: null, energy: null })
  }
  const addCard = (kind: TextKind, ref: BoardCard, side: SideName | null, holder?: PokemonView) => {
    // Its name says everything, also when it left the card data.
    if (basicEnergyType(ref.name)) return
    const card = cards.get(ref.id)
    if (!card) return add(kind, ref, null, null, side, holder)
    for (const { name, effect } of card.abilities) add('ability', ref, name, effect, side, holder)
    if (card.effect || card.category !== 'Pokemon') add(kind, ref, null, card.effect, side, holder)
  }
  for (const shown of pokemon) {
    addCard('pokemon', shown.pokemon.card, shown.side, shown)
    for (const tool of shown.pokemon.tools) addCard('tool', tool, shown.side, shown)
    for (const energy of shown.pokemon.energy) addCard('energy', energy, shown.side, shown)
  }
  if (board.stadium) addCard('stadium', board.stadium, null)
  for (const side of SIDES) {
    for (const card of board.sides[side].played) addCard('played', card, side)
  }
  return sources
}

interface Applying<K extends Effect['kind']> {
  source: Source
  effect: Extract<Effect, { kind: K }>
  place: Place
}

/** The effects of one kind that work now. One that does not stack is there once for each player. */
export function applying<K extends Effect['kind']>(view: BoardView, kind: K): Applying<K>[] {
  const seen = new Set<string>()
  return view.sources.flatMap((source) => {
    if (source.offBy !== null) return []
    const place = { view, source }
    const found = source.read.effects.filter(
      (effect): effect is Extract<Effect, { kind: K }> =>
        effect.kind === kind &&
        (!effect.thisTurn || view.board.turn === source.side) &&
        effect.when.every((condition) => condition(place)),
    )
    if (found.length && source.read.unique) {
      const key = `${source.side} ${source.title ?? source.card.name}`
      if (seen.has(key)) return []
      seen.add(key)
    }
    return found.map((effect) => ({ source, effect, place }))
  })
}

/** A Stadium is certain. An Ability removes others once nothing can remove it any more. */
function removeAbilities(view: BoardView): void {
  const removers = applying(view, 'no abilities')
  const removes = ({ effect, place }: (typeof removers)[number], source: Source) =>
    source.kind === 'ability' &&
    source.title !== effect.except &&
    (!effect.only || effect.only.test(source.text ?? '')) &&
    effect.on(source.holder!, place)
  const works = new Set(removers.filter(({ source }) => source.kind !== 'ability'))
  let open = removers.filter((remover) => !works.has(remover))
  for (let before = -1; before !== open.length;) {
    before = open.length
    open = open.filter((remover) => {
      if ([...works].some((other) => removes(other, remover.source))) return false
      if (open.some((other) => removes(other, remover.source))) return true
      works.add(remover)
      return false
    })
  }
  view.conflict = open.map(({ source }) => source.card.name)
  for (const source of view.sources) {
    const by = [...works].find((remover) => removes(remover, source))
    if (by) source.offBy = by.source.card.name
  }
  for (const shown of view.pokemon) {
    shown.abilities = shown.abilities.filter(({ name }) =>
      view.sources.some(
        ({ holder, title, offBy }) => holder === shown && title === name && offBy === null,
      ),
    )
  }
}

function addEnergy(view: BoardView): void {
  // The last sentence that counts replaces the ones before it.
  for (const { source, effect } of applying(view, 'provides')) source.energy = effect.energy
  const doubled = applying(view, 'double energy')
  for (const shown of view.pokemon) {
    const special = view.sources.filter(({ kind, holder }) => kind === 'energy' && holder === shown)
    shown.energyCards = shown.pokemon.energy.map((card) => {
      const type = basicEnergyType(card.name)
      if (!type) {
        // Copies of a card on the same Pokémon provide the same.
        const source = special.find((other) => other.card.id === card.id)
        return { card, provides: source?.energy ?? [] }
      }
      const twice = doubled.some(
        ({ effect, place }) => effect.type === type && effect.on(shown, place),
      )
      return { card, provides: twice ? [[type], [type]] : [[type]] }
    })
    shown.energy = shown.energyCards.flatMap(({ provides }) => provides)
    shown.energyUnknown = special.some(({ read }) => read.rest !== null)
  }
}

export const viewOf = (view: BoardView, pokemon: BoardPokemon | null): PokemonView | undefined =>
  view.pokemon.find((shown) => shown.pokemon === pokemon)
