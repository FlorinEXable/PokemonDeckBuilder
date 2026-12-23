import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import { countableVariants } from '../../core/collection'
import type { Collection, OwnedCopies } from '../../shared/collection'

/** The user's collection, for every place that shows a card. */
export interface CollectionEditor {
  /** Every owned copy. Another list after every change. */
  owned: OwnedCopies[]
  /** The variants of a card that can be counted, with the copies the user owns. */
  getCounts: (cardId: string) => { variant: string; count: number }[]
  change: (cardId: string, variant: string, change: number) => void
  /** The most variants that any card has. */
  maxVariants: number
  /** Owned copies whose card left the card data. */
  notStored: OwnedCopies[]
  /** Whether tiles show the owned copies. */
  counting: boolean
  setCounting: (counting: boolean) => void
}

/** Null until the collection is loaded. */
export const CollectionContext = createContext<CollectionEditor | null>(null)

/** Keeps the collection up to date. `dataVersion` changes when the stored cards do. */
export function useCollection(dataVersion: string) {
  const [collection, setCollection] = useState<Collection>()
  const [counting, setCounting] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let current = true
    window.api.getCollection().then(
      (next) => {
        if (!current) return
        setCollection(next)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [dataVersion])

  const change = useCallback((cardId: string, variant: string, amount: number) => {
    window.api.changeOwned(cardId, variant, amount).then(
      (owned) => {
        setCollection((last) => last && { ...last, owned })
        setError(undefined)
      },
      (reason: unknown) => setError(String(reason)),
    )
  }, [])

  const editor = useMemo<CollectionEditor | null>(() => {
    if (!collection) return null
    const { owned, variants } = collection
    const byCard = new Map<string, OwnedCopies[]>()
    for (const copies of owned) {
      byCard.set(copies.cardId, [...(byCard.get(copies.cardId) ?? []), copies])
    }
    return {
      owned,
      getCounts: (cardId) => {
        const mine = byCard.get(cardId) ?? []
        return countableVariants(
          variants[cardId] ?? [],
          mine.map((copies) => copies.variant),
        ).map((variant) => ({
          variant,
          count: mine.find((copies) => copies.variant === variant)?.count ?? 0,
        }))
      },
      change,
      maxVariants: Math.max(1, ...Object.values(variants).map((list) => list.length)),
      notStored: owned.filter(({ cardId }) => !variants[cardId]),
      counting,
      setCounting,
    }
  }, [collection, change, counting])
  return { editor, error }
}
