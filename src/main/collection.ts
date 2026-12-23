import { countableVariants, findNeeds, type CardGroups, type NamedDeck } from '../core/collection'
import { formatDeckText, type Printing } from '../core/deckText'
import { countCards } from '../core/deck'
import type { CardNeed, Collection, DeckNeeds, OwnedCopies } from '../shared/collection'
import type { DeckCard } from '../shared/decks'
import type { NeedsPrice } from '../shared/prices'
import { changeOwned, listOwned } from './db/collection'
import type { Databases } from './db/databases'
import type { SavedCard } from './db/decks'

interface CardData {
  list: (ids: string[]) => SavedCard[]
  getVariants: () => Record<string, string[]>
  getCardGroups: () => CardGroups
  /** Every stored card. */
  listPrintings: () => Printing[]
  getPrice: (needs: CardNeed[]) => NeedsPrice | null
}

/** Joins the user's collection with the card data and the decks. */
export function createCollectionStore(
  user: Databases['user'],
  cards: CardData,
  listDecks: () => (NamedDeck & { id: number })[],
) {
  const get = (): Collection => ({ owned: listOwned(user), variants: cards.getVariants() })

  /** The ids of the printings with at least one copy. */
  const getOwnedIds = () => new Set(listOwned(user).map(({ cardId }) => cardId))

  /** Returns everything the user owns now. */
  function change(cardId: string, variant: string, amount: number): OwnedCopies[] {
    const saved = listOwned(user).filter((copies) => copies.cardId === cardId)
    const card = cards.list([cardId])[0] ?? (saved[0] && { ...saved[0], id: cardId })
    if (!card) throw new Error('This card is not in the card data.')
    const variants = countableVariants(
      cards.getVariants()[cardId] ?? [],
      saved.map((copies) => copies.variant),
    )
    if (!variants.includes(variant)) throw new Error('This card does not have this variant.')
    changeOwned(user, card, variant, amount)
    return listOwned(user)
  }

  /** What a deck needs. Null when it does not exist. */
  function getNeeds(deckId: number): DeckNeeds | null {
    const decks = listDecks()
    const deck = decks.find(({ id }) => id === deckId)
    if (!deck) return null
    const owned = new Map<string, number>()
    for (const { cardId, count } of listOwned(user)) {
      owned.set(cardId, (owned.get(cardId) ?? 0) + count)
    }
    const needs = findNeeds(
      deck.cards,
      decks.filter(({ id }) => id !== deckId),
      owned,
      cards.getCardGroups(),
    )

    const missing = new Map(
      needs.flatMap(({ printings }) =>
        printings.map((printing) => [printing.id, printing.missing]),
      ),
    )
    const toFind = deck.cards.flatMap((card): DeckCard[] => {
      const count = missing.get(card.id) ?? 0
      return count && !card.missing ? [{ ...card, count }] : []
    })
    return {
      cards: needs,
      basicEnergy: countCards(deck.cards.filter((card) => !missing.has(card.id))),
      missing: needs.reduce((sum, card) => sum + card.missing, 0),
      ...formatDeckText(toFind, toFind.length ? cards.listPrintings() : []),
      price: cards.getPrice(needs),
    }
  }

  return { get, getOwnedIds, change, getNeeds }
}
