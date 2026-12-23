import type { Card } from '../../shared/cards'
import { basicEnergyType } from '../cards/normalize'
import { parseAmount } from '../damage'
import {
  findTarget,
  otherSide,
  pokemonOf,
  type Board,
  type BoardCard,
  type SideName,
  type TextEffect,
} from './state'

/** One text in play that can matter to the attacks of one side. */
export interface BoardText {
  /** For what the user enters about this attacker and this target. */
  key: string
  /** For what the user says about the text itself, whatever the board. */
  textKey: string
  place: TextPlace
  /** The name of the card. */
  source: string
  /** The name of the Ability, if it is one. */
  title: string | null
  /** Null when the card data does not have the text, so that nobody knows what it does. */
  text: string | null
  /** How many cards in this place have it. What the user enters is for all of them together. */
  copies: number
  /** Whether the user said that it never changes damage. */
  harmless: boolean
  /** What the user entered. */
  effect: TextEffect | null
}

export type TextPlace =
  | 'attacker'
  | 'target'
  | 'own Pokémon'
  | 'other Pokémon'
  | 'stadium'
  | 'own played'
  | 'other played'

/** Every text in play, except those of the attacks. The order does not depend on what was entered. */
export function findTexts(
  board: Board,
  side: SideName,
  cards: ReadonlyMap<string, Card>,
  /** Stands for the attacker and the target. */
  pair: string,
): BoardText[] {
  const own = board.sides[side]
  const other = board.sides[otherSide(side)]
  const target = findTarget(board, side).pokemon
  const found = new Map<string, Omit<BoardText, 'key' | 'harmless' | 'effect'>>()

  const add = (
    place: TextPlace,
    { name }: BoardCard,
    title: string | null,
    text: string | null,
  ) => {
    const textKey = JSON.stringify([name, title, text])
    const id = `${place} ${textKey}`
    const copies = (found.get(id)?.copies ?? 0) + 1
    found.set(id, { textKey, place, source: name, title, text, copies })
  }
  const addCard = (place: TextPlace, ref: BoardCard) => {
    // Its name says everything, also when it left the card data.
    if (basicEnergyType(ref.name)) return
    const card = cards.get(ref.id)
    if (!card) return add(place, ref, null, null)
    for (const { name, effect } of card.abilities) add(place, ref, name, effect)
    if (card.category === 'Pokemon' ? card.effect : !isPlainFossil(card)) {
      add(place, ref, null, card.effect)
    }
  }

  const places = [
    ...pokemonOf(own).map((pokemon) => ({
      pokemon,
      place: pokemon === own.active ? ('attacker' as const) : ('own Pokémon' as const),
    })),
    ...pokemonOf(other).map((pokemon) => ({
      pokemon,
      place: pokemon === target ? ('target' as const) : ('other Pokémon' as const),
    })),
  ].sort((a, b) => ORDER.indexOf(a.place) - ORDER.indexOf(b.place))
  for (const { pokemon, place } of places) {
    for (const card of [pokemon.card, ...pokemon.tools, ...pokemon.energy]) addCard(place, card)
  }
  if (board.stadium) addCard('stadium', board.stadium)
  for (const card of own.played) addCard('own played', card)
  for (const card of other.played) addCard('other played', card)

  return [...found.values()].map((text) => {
    // Another number of copies can do something else, so the user must enter it again.
    const key = JSON.stringify([pair, text.place, text.copies, text.textKey])
    const harmless = board.harmless.includes(text.textKey)
    return { ...text, key, harmless, effect: harmless ? null : (board.effects[key] ?? null) }
  })
}

const ORDER: readonly TextPlace[] = ['attacker', 'target', 'own Pokémon', 'other Pokémon']

/** Whether the user entered what a text does, in a way that can be used. */
export function isCounted({ harmless, effect }: BoardText): boolean {
  if (harmless) return true
  if (!effect) return false
  return !('amount' in effect) || isAmount(effect.amount)
}

export const isAmount = (amount: string) =>
  amount.trim() !== '' && parseAmount(amount, { signed: true }) !== null

/** How many texts are not counted. */
export const countTexts = (texts: readonly BoardText[]) =>
  texts.filter((text) => !isCounted(text)).length

/** The whole text only makes the Item a Pokémon, which the board does by itself. */
const FOSSIL =
  /^Play this card as if it were a \d+-HP Basic \{C\} Pokémon\. This card can['’]t be affected by any Special Conditions and can['’]t retreat\.\s+At any time during your turn, you may discard this card from play\.$/

const isPlainFossil = (card: Card) => FOSSIL.test(card.effect ?? '')
