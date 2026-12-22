import type { DeckCard } from '../shared/decks'
import { basicEnergyType, deckNameKey, ENERGY_CODES } from './cards/normalize'
import { countCards } from './deck'

export interface EnergyChart {
  /** The types that the deck has as Basic Energy or needs for an attack. */
  types: {
    type: string
    /** Basic Energy cards of this type. */
    energy: number
    /** Pokémon cards with an attack that needs this type. */
    pokemon: number
  }[]
  /** Special Energy. Its effect says what it provides, and the app does not work out effects. */
  special: NamedCount[]
}

export interface NamedCount {
  name: string
  count: number
}

export function getEnergyChart(cards: readonly DeckCard[]): EnergyChart {
  const known = cards.filter((card) => !card.missing)
  const isEnergy = (card: DeckCard) => card.kind.endsWith('Energy')
  const typeOf = (card: DeckCard) =>
    card.kind === 'Basic Energy' ? basicEnergyType(card.name) : null
  const count = (test: (card: DeckCard) => boolean) => countCards(known.filter(test))
  return {
    types: Object.keys(ENERGY_CODES)
      .map((type) => ({
        type,
        energy: count((card) => typeOf(card) === type),
        pokemon: count((card) => card.attackTypes.includes(type)),
      }))
      .filter(({ energy, pokemon }) => energy > 0 || pokemon > 0),
    special: [
      ...countByName(known.filter((card) => isEnergy(card) && typeOf(card) === null)).values(),
    ].sort(byName),
  }
}

/** The names on each step, from first to last. A count of 0 means that the deck lacks the card. */
export type EvolutionSteps = NamedCount[][]

/**
 * The evolution lines of the evolved Pokémon in a deck. Evolutions of the same first card share one
 * line. Basic Pokémon without an evolution in the deck have none.
 */
export function getEvolutionLines(cards: readonly DeckCard[]): EvolutionSteps[] {
  // Also cards that left the card data: their name is known, so they are not lacking.
  const inDeck = countByName(cards)
  const lines = new Map<string, Map<string, NamedCount>[]>()
  for (const card of cards) {
    if (!card.evolvesFrom.length) continue
    const root = card.evolvesFrom[0]!.map(deckNameKey).join('|')
    const line = lines.get(root) ?? []
    lines.set(root, line)
    for (const [index, names] of [...card.evolvesFrom, [card.name]].entries()) {
      const step = (line[index] ??= new Map())
      const found = names.filter((name) => inDeck.has(deckNameKey(name)))
      for (const name of found.length ? found : names) {
        const key = deckNameKey(name)
        step.set(key, inDeck.get(key) ?? { name, count: 0 })
      }
    }
  }
  return [...lines.values()]
    .map((line) => line.map((step) => [...step.values()].sort(byName)))
    .sort((a, b) => byName(a[0]![0]!, b[0]![0]!))
}

/** Adds up printings with the same name. */
function countByName(cards: readonly DeckCard[]): Map<string, NamedCount> {
  const names = new Map<string, NamedCount>()
  for (const { name, count } of cards) {
    const key = deckNameKey(name)
    names.set(key, {
      name: names.get(key)?.name ?? name,
      count: (names.get(key)?.count ?? 0) + count,
    })
  }
  return names
}

const byName = (a: NamedCount, b: NamedCount) => a.name.localeCompare(b.name, 'en')
