import { useContext, useState } from 'react'
import type { CardListItem } from '../../shared/browse'
import { MAX_OWNED, type OwnedCopies } from '../../shared/collection'
import { CollectionContext } from './collectionContext'
import { countLabel, variantLabel } from './labels'

interface Props {
  card: Pick<CardListItem, 'id' | 'name' | 'setName' | 'number'>
  title?: string
}

/** The copies the user owns of each variant of a card, with buttons to change them. */
export function OwnedCounts({ card, title }: Props) {
  const collection = useContext(CollectionContext)
  if (!collection) return null
  const name = `${card.name}, ${card.setName} ${card.number}`
  const list = (
    <ul className="owned-counts" aria-label={`Owned copies of ${name}`}>
      {collection.getCounts(card.id).map(({ variant, count }) => {
        const label = variantLabel(variant)
        return (
          <li key={variant} data-testid={`owned-${variant}`}>
            <span className="variant" title={label}>
              {label}
            </span>
            <button
              type="button"
              aria-label={`Own one less ${label} ${name}`}
              // Not `disabled`, which would drop the keyboard focus.
              aria-disabled={count === 0}
              onClick={() => count > 0 && collection.change(card.id, variant, -1)}
            >
              −
            </button>
            <span className={count > 0 ? 'count some' : 'count'} data-testid="owned">
              {count}
            </span>
            <button
              type="button"
              aria-label={`Own one more ${label} ${name}`}
              aria-disabled={count >= MAX_OWNED}
              onClick={() => count < MAX_OWNED && collection.change(card.id, variant, 1)}
            >
              +
            </button>
          </li>
        )
      })}
    </ul>
  )
  if (!title) return list
  return (
    <section className="owned-section" aria-label={title}>
      <h3>{title}</h3>
      {list}
    </section>
  )
}

/**
 * Owned copies that no tile can show, because their card left the card data. They stay listed at 0, so
 * that the next one never moves under the pointer.
 */
export function LostCopies() {
  const collection = useContext(CollectionContext)
  const [first] = useState(collection?.notStored ?? [])
  if (!collection) return null
  const isListed = (copies: OwnedCopies) =>
    first.some(({ cardId, variant }) => cardId === copies.cardId && variant === copies.variant)
  // The collection is read again a moment after a card update.
  const lost = [...first, ...collection.notStored.filter((copies) => !isListed(copies))]
  if (!lost.length) return null
  return (
    <details className="lost-copies">
      <summary>
        {countLabel(lost.length, 'owned card')} no longer in the card data. A copy removed here
        cannot be added again.
      </summary>
      <ul className="owned-counts">
        {lost.map(({ cardId, variant, name, setName, number }) => {
          const count =
            collection.owned.find((own) => own.cardId === cardId && own.variant === variant)
              ?.count ?? 0
          const label = `${name}, ${setName} ${number}, ${variantLabel(variant)}`
          return (
            <li key={`${cardId} ${variant}`}>
              <span className="variant" title={label}>
                {label}
              </span>
              <button
                type="button"
                aria-label={`Own one less ${label}`}
                aria-disabled={count === 0}
                onClick={() => count > 0 && collection.change(cardId, variant, -1)}
              >
                −
              </button>
              <span className="count">{count}</span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}
