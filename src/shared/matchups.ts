import type { DeckCard } from './decks'

/** For the plan and for the notes, each. */
export const MAX_MATCHUP_TEXT = 20_000
export const MAX_GAME_NOTE = 500

export const GAME_RESULTS = ['win', 'loss', 'tie'] as const
export type GameResult = (typeof GAME_RESULTS)[number]

/** What the user enters about one game. */
export interface NewGame {
  result: GameResult
  /** The date it was played, as YYYY-MM-DD. */
  playedOn: string
  /** Null when the user did not say. */
  wentFirst: boolean | null
  note: string
}

export interface Game extends NewGame {
  id: number
}

/** How many games ended in each way. */
export interface GameRecord {
  wins: number
  losses: number
  ties: number
}

/** A deck that others play. All decks of the user share it. */
export interface Opponent {
  id: number
  name: string
  /** ISO date and time. A new one can get the id of a deleted one, but not its date. */
  createdAt: string
  /** One entry per printing. Empty when the list is not known. */
  cards: DeckCard[]
}

/** One opposing deck, seen from one deck of the user. */
export interface MatchupSummary {
  opponentId: number
  name: string
  /** How many cards its list holds. */
  cards: number
  record: GameRecord
  /** Whether there is a plan or a note. */
  hasText: boolean
  /** What deleting the opposing deck would delete, over all decks of the user. */
  allGames: number
  allTexts: number
}

export interface MatchupText {
  plan: string
  notes: string
}

export interface Matchup extends MatchupText {
  opponent: Opponent
  /** Last played first. */
  games: Game[]
}
