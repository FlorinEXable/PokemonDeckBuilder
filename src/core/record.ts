import type { Game, GameRecord } from '../shared/matchups'

export function countGames(games: readonly Pick<Game, 'result'>[]): GameRecord {
  const count = (result: Game['result']) => games.filter((game) => game.result === result).length
  return { wins: count('win'), losses: count('loss'), ties: count('tie') }
}

export const totalGames = ({ wins, losses, ties }: GameRecord) => wins + losses + ties

export function addRecords(records: readonly GameRecord[]): GameRecord {
  return records.reduce(
    (sum, { wins, losses, ties }) => ({
      wins: sum.wins + wins,
      losses: sum.losses + losses,
      ties: sum.ties + ties,
    }),
    { wins: 0, losses: 0, ties: 0 },
  )
}

/** The share of all games that were won. A tie is a game that was not won. Null without games. */
export function winRate(record: GameRecord): number | null {
  const total = totalGames(record)
  return total === 0 ? null : record.wins / total
}

/** Wins, losses and ties, as tournaments write them: 3-1-0. */
export const formatRecord = ({ wins, losses, ties }: GameRecord) => `${wins}-${losses}-${ties}`
