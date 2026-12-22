import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import type { Deck } from '../../shared/decks'

/** The open deck, for every place that shows a card. */
export interface DeckEditor {
  /** Copies in the deck by card id. */
  counts: ReadonlyMap<string, number>
  change: (cardId: string, change: number) => void
}

/** Null when no deck is open. */
export const DeckContext = createContext<DeckEditor | null>(null)

/** Marks a dragged card, so that nothing else can be dropped on a deck. */
export const DRAG_TYPE = 'application/x-pokemon-card'

/** Keeps the open deck up to date. `dataVersion` changes when the stored cards do. */
export function useDeck(dataVersion: string) {
  const [openId, setOpenId] = useState<number>()
  const [loaded, setLoaded] = useState<Deck | null>(null)
  const [error, setError] = useState<string>()
  /** Increases to load the deck again. */
  const [request, setRequest] = useState(0)

  useEffect(() => {
    if (openId === undefined) return
    let current = true
    window.api.getDeck(openId).then(
      (deck) => {
        if (!current) return
        setLoaded(deck)
        setError(undefined)
        if (!deck) setOpenId(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [openId, dataVersion, request])

  const open = useCallback((id: number | undefined) => {
    setOpenId(id)
    setError(undefined)
    // Tries again when the same deck could not be loaded.
    setRequest((last) => last + 1)
  }, [])
  const reload = useCallback(() => setRequest((last) => last + 1), [])

  const change = useCallback(
    (cardId: string, change: number) => {
      if (openId === undefined) return
      window.api.changeDeckCard(openId, cardId, change).then(
        (deck) => {
          setLoaded(deck)
          setError(undefined)
        },
        (reason: unknown) => setError(String(reason)),
      )
    },
    [openId],
  )

  // The last loaded deck can be another one, while the next is loading or after closing.
  const deck = loaded?.id === openId ? loaded : null
  const editor = useMemo<DeckEditor | null>(
    () => deck && { counts: new Map(deck.cards.map((card) => [card.id, card.count])), change },
    [deck, change],
  )
  return { deck, editor, error, open, reload }
}
