import type { DeckCard } from '../shared/decks'
import { canStartGame, findDeckProblems, HAND_SIZE, isBasicPokemon, PRIZES } from './odds'

/**
 * Practice draws after the setup in GAME_RULES.md section 5, by the same rules as the odds. Nothing here
 * changes a game: every step returns a new one.
 */

/** Gives a number from 0 up to, but not including, 1, like Math.random. */
export type Random = () => number

/** One copy of a card. */
export interface PracticeCard {
  /** Different for every copy in the deck. */
  key: string
  card: DeckCard
}

export interface PracticeGame {
  /** The deck as it was at the start. Later changes of the deck do not reach the game. */
  deck: readonly DeckCard[]
  /**
   * - `mulligan`: no card in the hand can start, so it must be drawn again.
   * - `choice`: there is no Basic Pokémon, but another card can start. The player keeps the hand or not.
   * - `playing`: the hand is kept and the Prizes are set aside.
   */
  phase: 'mulligan' | 'choice' | 'playing'
  /** Mulligans so far, including a hand on screen that cannot start. */
  mulligans: number
  openingHand: readonly PracticeCard[]
  /** Empty until the hand is kept. */
  prizes: readonly PracticeCard[]
  /** The cards left in the deck, the next one first. */
  left: readonly PracticeCard[]
  /** One card for each of the player's own turns, the first turn first. */
  drawn: readonly PracticeCard[]
}

/** Throws for a deck without odds. See findDeckProblems. */
export function startPractice(deck: readonly DeckCard[], random: Random): PracticeGame {
  const problems = findDeckProblems(deck)
  if (problems.length) throw new Error(problems.join(' '))
  return deal(deck, 0, random)
}

function deal(deck: readonly DeckCard[], mulligans: number, random: Random): PracticeGame {
  const copies = deck.flatMap((card) =>
    Array.from({ length: card.count }, (_, copy) => ({ key: `${card.id} ${copy}`, card })),
  )
  const cards = shuffle(copies, random)
  const openingHand = cards.slice(0, HAND_SIZE)
  const game = { deck, mulligans, openingHand, prizes: [], left: cards.slice(HAND_SIZE), drawn: [] }
  if (openingHand.some(({ card }) => isBasicPokemon(card))) return setAsidePrizes(game)
  if (openingHand.some(({ card }) => canStartGame(card))) return { ...game, phase: 'choice' }
  return { ...game, phase: 'mulligan', mulligans: mulligans + 1 }
}

const setAsidePrizes = (game: Omit<PracticeGame, 'phase'>): PracticeGame => ({
  ...game,
  phase: 'playing',
  prizes: game.left.slice(0, PRIZES),
  left: game.left.slice(PRIZES),
})

/** Keeps a hand that the player may also draw again. */
export function keepHand(game: PracticeGame): PracticeGame {
  return game.phase === 'choice' ? setAsidePrizes(game) : game
}

/** Shuffles the hand back and draws a new one, unless the hand must be kept. */
export function drawAgain(game: PracticeGame, random: Random): PracticeGame {
  if (game.phase === 'playing') return game
  // A hand that cannot start was counted when it was drawn.
  return deal(game.deck, game.mulligans + (game.phase === 'choice' ? 1 : 0), random)
}

/** Draws the card for the player's next turn, if there is one left. */
export function drawForTurn(game: PracticeGame): PracticeGame {
  const [next, ...left] = game.left
  if (game.phase !== 'playing' || !next) return game
  return { ...game, drawn: [...game.drawn, next], left }
}

type Copies = Pick<DeckCard, 'id' | 'count'>

/** Whether two decks have the same copies of the same printings, in any order. */
export function sameCards(a: readonly Copies[], b: readonly Copies[]): boolean {
  const counts = new Map(a.map(({ id, count }) => [id, count]))
  return a.length === b.length && b.every(({ id, count }) => counts.get(id) === count)
}

/** A shuffled copy in which every order is equally likely (Fisher-Yates). */
export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const shuffled = [...items]
  for (let last = shuffled.length - 1; last > 0; last--) {
    const other = Math.floor(random() * (last + 1))
    ;[shuffled[last], shuffled[other]] = [shuffled[other]!, shuffled[last]!]
  }
  return shuffled
}
