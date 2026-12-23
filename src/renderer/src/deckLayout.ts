import { useCallback, useEffect, useState } from 'react'

/** What gets the large area on the left while a deck is open. The other one is beside it. */
export const DECK_LAYOUTS = ['cards', 'deck', 'deck-only'] as const
export type DeckLayout = (typeof DECK_LAYOUTS)[number]

export const LAYOUT_LABELS: Record<DeckLayout, { label: string; title: string }> = {
  cards: { label: 'Cards', title: 'All cards large, with the deck at the side' },
  deck: { label: 'Deck', title: 'The deck large, with all cards at the side' },
  'deck-only': { label: 'Deck only', title: 'The deck over the full width' },
}

/** The layout for every deck, remembered in the settings. */
export function useDeckLayout() {
  /** Undefined until the setting is read. */
  const [layout, setLayout] = useState<DeckLayout>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    window.api.getSetting('deckLayout').then(
      (value) => {
        const saved = DECK_LAYOUTS.find((name) => name === value)
        setLayout((last) => last ?? saved)
      },
      (reason: unknown) => setError(String(reason)),
    )
  }, [])

  const change = useCallback((next: DeckLayout) => {
    setLayout(next)
    window.api.setSetting('deckLayout', next).then(
      () => setError(undefined),
      (reason: unknown) => setError(String(reason)),
    )
  }, [])

  return { layout: layout ?? 'deck', change, error }
}
