import { useEffect, useState } from 'react'
import type { BoardCard, BoardDeck } from '../../core/board/state'
import { groupDeck } from '../../core/deck'
import type { DeckCard, DeckSummary } from '../../shared/decks'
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

/** Null when the deck does not exist any more. */
export async function loadBoardDeck(
  source: BoardDeck['source'],
  id: number,
  opponents: readonly Opponent[],
): Promise<BoardDeck | null> {
  const deck =
    source === 'deck'
      ? await window.api.getDeck(id)
      : opponents.find((opponent) => opponent.id === id)
  if (!deck) return null
  return { source, id, name: deck.name, cards: copyList(deck.cards) }
}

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
