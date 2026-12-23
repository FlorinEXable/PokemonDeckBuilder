import { parseAmount } from '../damage'
import type { BoardPokemon, SideName, TextEffect } from './state'
import { findLasting } from './attackTexts'
import type { BoardView, PokemonView, Source } from './view'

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
  /**
   * The part that the app does not recognise. Null when it recognises everything. Empty when the card
   * data does not have the text.
   */
  rest: string | null
  /** What the app counts for these attacks. Null when the text never changes damage. */
  counted: string[] | null
  /** Whether the user said that the rest never changes damage. */
  harmless: boolean
  /** What the user entered for the rest. */
  effect: TextEffect | null
  /**
   * Whether it is of an attack that may have been used last turn. It counts only when the user says what
   * it does now.
   */
  lastTurn: boolean
  /** The only attack that it changes. Null for all of them. */
  onlyFor: string | null
}

export type TextPlace =
  | 'attacker'
  | 'target'
  | 'own Pokémon'
  | 'other Pokémon'
  | 'stadium'
  | 'own played'
  | 'other played'

const ORDER: readonly TextPlace[] = [
  'attacker',
  'target',
  'own Pokémon',
  'other Pokémon',
  'stadium',
  'own played',
  'other played',
]

/** Every text in play, except those of the attacks. The order does not depend on what was entered. */
export function findTexts(
  { board, sources }: BoardView,
  side: SideName,
  target: BoardPokemon | null,
  /** What each text does to these attacks. */
  counted: ReadonlyMap<Source, readonly string[]>,
  /** Stands for the attacker and the target. */
  pair: string,
): BoardText[] {
  const found = new Map<
    string,
    Omit<BoardText, 'key' | 'harmless' | 'effect' | 'lastTurn' | 'onlyFor'>
  >()
  const placeOf = ({ kind, side: owner, holder }: Source): TextPlace => {
    if (kind === 'stadium') return 'stadium'
    if (!holder) return owner === side ? 'own played' : 'other played'
    if (owner === side) return holder.isActive ? 'attacker' : 'own Pokémon'
    return holder.pokemon === target ? 'target' : 'other Pokémon'
  }
  for (const source of sources) {
    const { card, title, text, read, offBy } = source
    const place = placeOf(source)
    const textKey = JSON.stringify([card.name, title, text])
    const id = `${place} ${textKey}`
    const last = found.get(id)
    // Without its effect, it does not matter what the text says.
    const rest = offBy === null ? read.rest : null
    const says =
      offBy !== null
        ? [`No effect, because of ${offBy}`]
        : read.effects.length
          ? (counted.get(source) ?? [])
          : null
    found.set(id, {
      textKey,
      place,
      source: card.name,
      title,
      text,
      copies: (last?.copies ?? 0) + 1,
      rest: last?.rest ?? rest,
      counted: says || last?.counted ? [...(last?.counted ?? []), ...(says ?? [])] : null,
    })
  }
  return [...found.values()]
    .sort((a, b) => ORDER.indexOf(a.place) - ORDER.indexOf(b.place))
    .map((text) => {
      // Another number of copies can do something else, so the user must enter it again.
      const key = JSON.stringify([pair, text.place, text.copies, text.textKey])
      const harmless = text.rest !== null && board.harmless.includes(text.textKey)
      const effect = text.rest === null || harmless ? null : (board.effects[key] ?? null)
      return { ...text, key, harmless, effect, lastTurn: false, onlyFor: null }
    })
}

/**
 * What the attacks of the last turn can still do to those of now: what the attacker did in its own last
 * turn, and the target in the turn before this one. The board does not know which attack was used.
 */
export function findLastTurn(
  { board }: BoardView,
  attacker: PokemonView,
  /** Null when it is on the Bench, where these effects end. */
  target: PokemonView | null,
  pair: string,
): BoardText[] {
  const textsOf = ({ card, name }: PokemonView, place: 'attacker' | 'target') =>
    (card?.attacks ?? []).flatMap((attack) =>
      findLasting(attack, place === 'attacker').map((text): BoardText => {
        const textKey = JSON.stringify([name, attack.name, text])
        const key = JSON.stringify([pair, place, 'last turn', textKey])
        return {
          key,
          textKey,
          place,
          source: name,
          title: attack.name,
          text,
          copies: 1,
          rest: text,
          counted: null,
          harmless: false,
          effect: board.effects[key] ?? null,
          lastTurn: true,
          onlyFor:
            /\bthis Pokémon's (.+?) attack(?:'s base damage| does)\b/.exec(text)?.[1] ?? null,
        }
      }),
    )
  return [...textsOf(attacker, 'attacker'), ...(target ? textsOf(target, 'target') : [])]
}

/** Whether the app recognises the text, or the user entered what it does in a way that can be used. */
export function isCounted({ rest, harmless, effect, lastTurn }: BoardText): boolean {
  if (rest === null || harmless) return true
  if (!effect) return lastTurn
  return !('amount' in effect) || isAmount(effect.amount)
}

export const isAmount = (amount: string) =>
  amount.trim() !== '' && parseAmount(amount, { signed: true }) !== null

/** How many texts are not counted. */
export const countTexts = (texts: readonly BoardText[]) =>
  texts.filter((text) => !isCounted(text)).length
