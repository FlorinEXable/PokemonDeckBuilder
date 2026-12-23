import { countGames } from '../core/record'
import type { DeckCard, DeckCardInfo } from '../shared/decks'
import type { ImportCard } from '../shared/deckText'
import type { Matchup, MatchupSummary, Opponent } from '../shared/matchups'
import type { Databases } from './db/databases'
import {
  getMatchupText,
  getOpponent,
  listGames,
  listMatchupTexts,
  listOpponents,
  listResults,
  setOpponentCards,
} from './db/matchups'
import { joinCards, readCardList } from './decks'

/** Joins opposing decks and their matchups with the current card data. */
export function createMatchupStore(
  user: Databases['user'],
  listCards: (ids: string[]) => DeckCardInfo[],
) {
  /** Every opposing deck, by name. */
  function opponents(): Opponent[] {
    const saved = listOpponents(user).sort(byName)
    const cards = joinCards(
      saved.map((opponent) => opponent.cards),
      listCards,
    )
    return saved.map(({ id, name }, index) => ({ id, name, cards: cards[index]! }))
  }

  /** What one deck has against every opposing deck, by name. */
  function list(deckId: number): MatchupSummary[] {
    const games = listResults(user)
    const texts = listMatchupTexts(user)
    return listOpponents(user)
      .sort(byName)
      .map(({ id, name, cards }) => {
        const against = games.filter(({ opponentId }) => opponentId === id)
        const written = texts.filter(({ opponentId }) => opponentId === id)
        return {
          opponentId: id,
          name,
          cards: cards.reduce((sum, { count }) => sum + count, 0),
          record: countGames(against.filter((game) => game.deckId === deckId)),
          hasText: written.some((text) => text.deckId === deckId),
          allGames: against.length,
          allTexts: written.length,
        }
      })
  }

  /** Null when the opposing deck does not exist. */
  function get(deckId: number, opponentId: number): Matchup | null {
    const saved = getOpponent(user, opponentId)
    if (!saved) return null
    const cards: DeckCard[] = joinCards([saved.cards], listCards)[0]!
    return {
      opponent: { ...saved, cards },
      ...getMatchupText(user, deckId, opponentId),
      games: listGames(user, deckId, opponentId),
    }
  }

  /** Replaces the list. An empty one removes it. */
  function setCards(opponentId: number, cards: readonly ImportCard[]): void {
    setOpponentCards(user, opponentId, readCardList(cards, listCards))
  }

  return { opponents, list, get, setCards }
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en')
