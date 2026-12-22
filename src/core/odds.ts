import type { DeckCard } from '../shared/decks'
import { basicEnergyType, deckNameKey } from './cards/normalize'
import { countCards, DECK_SIZE, groupDeck, isUnknown } from './deck'

/**
 * Odds of plain draws, after the setup in GAME_RULES.md section 5: draw 7 cards, again until there is
 * a card among them that can start, then set aside 6 Prizes. Cards that search or draw are not
 * considered, nor are the extra cards for the opponent's mulligans.
 */

export const HAND_SIZE = 7
export const PRIZES = 6
const AFTER_HAND = DECK_SIZE - HAND_SIZE

/** All cards with one name, across printings. */
export interface NameCount {
  key: string
  name: string
  /** See CARD_KINDS. */
  kind: string
  copies: number
  /** How many of the copies can start the game in the Active Spot, so that a hand can be kept. */
  starters: number
}

export type DeckOdds =
  | {
      known: false
      /** Why no odds can be given. */
      problems: string[]
    }
  | {
      known: true
      /** Basic Pokémon in the deck. */
      basics: number
      /** Those, and the cards whose text lets them start. A hand with only the latter counts as kept. */
      starters: number
      mulligan: number
      /** Sorted by kind, then by name. */
      names: NameCount[]
    }

/** The only source of odds for a real deck, because it refuses decks that would give wrong ones. */
export function getDeckOdds(cards: readonly DeckCard[]): DeckOdds {
  const names = countNames(cards)
  const problems = findDeckProblems(cards)
  if (problems.length) return { known: false, problems }
  const basics = countBasics(cards)
  const starters = names.reduce((total, name) => total + name.starters, 0)
  return { known: true, basics, starters, mulligan: mulliganChance(starters), names }
}

export const isBasicPokemon = (card: DeckCard) => card.kind === 'Pokemon' && card.stage === 'Basic'

/** Whether a hand with this card can be kept, because it can start in the Active Spot. */
export const canStartGame = (card: DeckCard) => isBasicPokemon(card) || card.canStart

const countBasics = (cards: readonly DeckCard[]) => countCards(cards.filter(isBasicPokemon))

/** Why a deck can have no odds and no practice draws. Empty when it can. */
export function findDeckProblems(cards: readonly DeckCard[]): string[] {
  const problems: string[] = []
  const size = countCards(cards)
  if (size !== DECK_SIZE) {
    problems.push(`The deck has ${size} of ${DECK_SIZE} cards.`)
  }
  const list = (unknown: DeckCard[]) => [...new Set(unknown.map(({ name }) => name))].join(', ')
  const missing = cards.filter(isUnknown)
  if (missing.length) {
    problems.push(
      `Not in the card data, so the app cannot tell whether they are Basic Pokémon: ${list(missing)}.`,
    )
  }
  const noStage = cards.filter((card) => card.kind === 'Pokemon' && !card.missing && !card.stage)
  if (noStage.length) {
    problems.push(`The card data does not give the stage of these Pokémon: ${list(noStage)}.`)
  }
  // Without a Basic Pokémon among the known cards, one of the others could still be it.
  if (countBasics(cards) === 0 && !missing.length && !noStage.length) {
    problems.push('The deck has no Basic Pokémon, and every deck needs one.')
  }
  return problems
}

function countNames(cards: readonly DeckCard[]): NameCount[] {
  const names = new Map<string, NameCount>()
  for (const card of groupDeck(cards).flatMap((group) => group.cards)) {
    const key = deckNameKey(card.name)
    // Also for a card that left the card data, because the name says enough.
    const kind = basicEnergyType(card.name) ? 'Basic Energy' : card.kind
    const entry = names.get(key) ?? { key, name: card.name, kind, copies: 0, starters: 0 }
    entry.copies += card.count
    if (canStartGame(card)) entry.starters += card.count
    names.set(key, entry)
  }
  return [...names.values()]
}

/** The chance that a hand has no card that can start. The same for every new hand. */
export function mulliganChance(starters: number): number {
  return 1 - chanceInCards(starters, HAND_SIZE)
}

/** The chance of at least one of `copies` among `drawn` random cards of a full deck. */
export function chanceInCards(copies: number, drawn: number): number {
  return 1 - choose(DECK_SIZE - copies, drawn) / choose(DECK_SIZE, drawn)
}

type Copies = Pick<NameCount, 'copies' | 'starters'>

/**
 * The chance of each number of copies in the opening hand that is kept, starting with 0 copies.
 * `deckStarters` counts every card in the deck that can start, including the copies.
 */
export function handChances({ copies, starters }: Copies, deckStarters: number): number[] {
  if (deckStarters < 1) throw new RangeError('Without a card that can start no hand can be kept.')
  const kept = choose(DECK_SIZE, HAND_SIZE) - choose(DECK_SIZE - deckStarters, HAND_SIZE)
  const others = DECK_SIZE - copies
  return upTo(Math.min(copies, HAND_SIZE), (inHand) => {
    const all = choose(copies, inHand) * choose(others, HAND_SIZE - inHand)
    const withoutStarter =
      choose(copies - starters, inHand) *
      choose(others - (deckStarters - starters), HAND_SIZE - inHand)
    return (all - withoutStarter) / kept
  })
}

/**
 * The chance of having drawn at least one copy by the start of the player's own turn `turn`. Turn 0 is
 * the opening hand. Going first or second makes no difference: both players draw at the start of each
 * of their turns, also the first.
 */
export function chanceByTurn(card: Copies, deckStarters: number, turn: number): number {
  // Prizes are random cards too, so drawing after setting them aside changes nothing.
  const noneDrawn = choose(AFTER_HAND - card.copies, turn) / choose(AFTER_HAND, turn)
  return 1 - handChances(card, deckStarters)[0]! * noneDrawn
}

/** The chance of each number of copies in the Prizes, starting with 0 copies. */
export function prizeChances(card: Copies, deckStarters: number): number[] {
  const hands = handChances(card, deckStarters)
  return upTo(Math.min(card.copies, PRIZES), (prized) =>
    hands.reduce((total, chance, inHand) => {
      const left = card.copies - inHand
      const ways = choose(left, prized) * choose(AFTER_HAND - left, PRIZES - prized)
      return total + (chance * ways) / choose(AFTER_HAND, PRIZES)
    }, 0),
  )
}

/** Never rounds to certain or impossible when it is not. */
export function formatChance(chance: number): string {
  // Smaller than any real chance here, so it can only be a rounding error.
  const error = 1e-12
  if (chance < error) return '0%'
  if (chance > 1 - error) return '100%'
  if (chance < 0.001) return '< 0.1%'
  if (chance > 0.999) return '> 99.9%'
  return `${(chance * 100).toFixed(1)}%`
}

/** In how many ways `picked` of `total` cards can be chosen. */
function choose(total: number, picked: number): number {
  if (picked < 0 || picked > total) return 0
  let ways = 1
  for (let step = 1; step <= picked; step++) ways = (ways * (total - picked + step)) / step
  return ways
}

const upTo = (last: number, value: (index: number) => number) =>
  Array.from({ length: last + 1 }, (_, index) => value(index))
