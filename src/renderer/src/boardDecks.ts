import { useEffect, useState } from 'react'
import type { BoardCard, BoardDeck, SideName } from '../../core/board/state'
import { groupDeck } from '../../core/deck'
import type { Deck, DeckCard, DeckSummary } from '../../shared/decks'
import type { Opponent } from '../../shared/matchups'

export interface DeckChoices {
  /** Decks of the user that are not empty. */
  decks: DeckSummary[]
  /** Opposing decks with a card list. */
  opponents: Opponent[]
  error: string | undefined
  /** Changes when the lists were read again, because a deck can have changed. */
  version: number
}

/** The decks to choose from. They change on other screens. */
export function useDeckChoices(active: boolean, dataVersion: string): DeckChoices {
  const [choices, setChoices] = useState<DeckChoices>({
    decks: [],
    opponents: [],
    error: undefined,
    version: 0,
  })
  useEffect(() => {
    if (!active) return
    let current = true
    Promise.all([window.api.listDecks(), window.api.listOpponents()]).then(
      ([decks, opponents]) =>
        current &&
        setChoices(({ version }) => ({
          decks: decks.filter(({ cards }) => cards > 0),
          opponents: opponents.filter(({ cards }) => cards.length > 0),
          error: undefined,
          version: version + 1,
        })),
      (reason: unknown) => current && setChoices((last) => ({ ...last, error: String(reason) })),
    )
    return () => {
      current = false
    }
  }, [active, dataVersion])
  return choices
}

/** Tells every deck apart, also a new one that got the id of a deleted one. */
export const deckValue = (
  source: BoardDeck['source'],
  { id, createdAt }: Pick<BoardDeck, 'id' | 'createdAt'>,
) => `${source} ${id} ${createdAt}`

/** Null when the deck does not exist any more. `value` comes from `deckValue`. */
export async function loadBoardDeck(
  value: string,
  opponents: readonly Opponent[],
): Promise<BoardDeck | null> {
  const [source, id] = value.split(' ') as [BoardDeck['source'], string]
  const deck =
    source === 'deck'
      ? await window.api.getDeck(Number(id))
      : opponents.find((opponent) => opponent.id === Number(id))
  return deck && deckValue(source, deck) === value ? copyDeck(source, deck) : null
}

/** What fills both sides of the board from a matchup. */
export type MatchupDecks = Record<SideName, BoardDeck>

export const copyMatchup = (deck: Deck, opponent: Opponent): MatchupDecks => ({
  opponent: copyDeck('opponent', opponent),
  you: copyDeck('deck', deck),
})

const copyDeck = (
  source: BoardDeck['source'],
  { id, createdAt, name, cards }: Pick<Deck, 'id' | 'createdAt' | 'name' | 'cards'>,
): BoardDeck => ({ source, id, createdAt, name, cards: copyList(cards) })

const copyList = (cards: readonly DeckCard[]): BoardDeck['cards'] =>
  groupDeck(cards).flatMap((group) =>
    group.cards.map((card) => ({
      ...toBoardCard(card),
      count: card.count,
      earlierStages: card.evolvesFrom.flat(),
    })),
  )

/** Only what a board keeps of a card. */
export const toBoardCard = ({ id, name, kind, setName, number }: BoardCard): BoardCard => ({
  id,
  name,
  kind,
  setName,
  number,
})
