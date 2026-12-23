import { useContext, useEffect, useState } from 'react'
import type { CardListItem, CardQuery, CardSort, FilterOptions } from '../../shared/browse'
import { CardFilters } from './CardFilters'
import { CardGrid } from './CardGrid'
import { CollectionContext } from './collectionContext'
import { LostCopies } from './OwnedCounts'

const SORT_LABELS: Record<CardSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  name: 'Name',
  'hp-high': 'Highest HP',
  'hp-low': 'Lowest HP',
}

interface Results {
  cards: CardListItem[]
  /** Different for every search. */
  search: number
}

interface Props {
  /** Changes when the stored cards do. */
  dataVersion: string
  query: CardQuery
  onQuery: (change: (last: CardQuery) => CardQuery) => void
  onOpen: (id: string) => void
}

/** Searches the stored cards as you type. */
export function CardBrowser({ dataVersion, query, onQuery, onOpen }: Props) {
  const collection = useContext(CollectionContext)
  const [options, setOptions] = useState<FilterOptions>()
  const [results, setResults] = useState<Results>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    window.api.getFilterOptions().then(setOptions, (reason: unknown) => setError(String(reason)))
  }, [dataVersion])

  useEffect(() => {
    // An answer that arrives after the next search started is out of date.
    let current = true
    window.api.searchCards(query).then(
      (cards) => {
        if (!current) return
        setResults((last) => ({ cards, search: (last?.search ?? 0) + 1 }))
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [query, dataVersion])

  const change = (changes: Partial<CardQuery>) => onQuery((last) => ({ ...last, ...changes }))
  const count = results?.cards.length ?? 0

  return (
    <div className="browser">
      <aside aria-label="Filters">
        {options && <CardFilters options={options} query={query} onChange={change} />}
      </aside>
      <div className="results">
        <div className="row toolbar">
          <input
            type="search"
            aria-label="Search cards"
            placeholder="Search cards"
            value={query.text}
            maxLength={200}
            onChange={(event) => change({ text: event.target.value })}
          />
          <label>
            <input
              type="checkbox"
              checked={query.searchCardText}
              onChange={(event) => change({ searchCardText: event.target.checked })}
            />
            Attacks and text too
          </label>
          <label title="Count the cards you own, below each card">
            <input
              type="checkbox"
              checked={collection?.counting ?? false}
              disabled={!collection}
              onChange={(event) => collection?.setCounting(event.target.checked)}
            />
            Count my cards
          </label>
          <select
            aria-label="Sort by"
            value={query.sort}
            onChange={(event) => change({ sort: event.target.value as CardSort })}
          >
            {Object.entries(SORT_LABELS).map(([sort, label]) => (
              <option key={sort} value={sort}>
                {label}
              </option>
            ))}
          </select>
          <span role="status" data-testid="result-count">
            {results && `${count.toLocaleString('en')} ${count === 1 ? 'card' : 'cards'}`}
          </span>
        </div>
        {error && <p role="alert">{error}</p>}
        {collection?.counting && <LostCopies key={dataVersion} />}
        {results && count === 0 && <p>No cards match. Try removing a filter.</p>}
        {results && count > 0 && (
          <CardGrid cards={results.cards} search={results.search} onOpen={onOpen} />
        )}
      </div>
    </div>
  )
}
