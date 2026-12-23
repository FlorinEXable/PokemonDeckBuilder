import { useContext, useEffect, useState } from 'react'
import {
  countFilters,
  NO_FILTERS,
  type CardListItem,
  type CardQuery,
  type CardSort,
  type FilterOptions,
  type GroupedCard,
} from '../../shared/browse'
import { CardFilters } from './CardFilters'
import { CardGrid } from './CardGrid'
import { CollectionContext } from './collectionContext'
import type { DeckLayout } from './deckLayout'
import { countLabel } from './labels'
import { LostCopies } from './OwnedCounts'

const SORT_LABELS: Record<CardSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  name: 'Name',
  'hp-high': 'Highest HP',
  'hp-low': 'Lowest HP',
}

interface Results {
  cards: CardListItem[] | GroupedCard[]
  /** How many printings match, when each card is shown once. */
  matching?: number
  /** Different for every search. */
  search: number
}

interface Props {
  /** Changes when the stored cards do. */
  dataVersion: string
  query: CardQuery
  /** It is at the side, and narrow, unless this is 'cards'. */
  layout: DeckLayout
  onQuery: (change: (last: CardQuery) => CardQuery) => void
  onOpen: (id: string) => void
}

/** Searches the stored cards as you type. */
export function CardBrowser({ dataVersion, query, layout, onQuery, onOpen }: Props) {
  const collection = useContext(CollectionContext)
  const [options, setOptions] = useState<FilterOptions>()
  const [results, setResults] = useState<Results>()
  const [error, setError] = useState<string>()
  /** Whether the user wants to see each card once. Undefined until the setting is read. */
  const [onePerCard, setOnePerCard] = useState<boolean>()
  const [settingError, setSettingError] = useState<string>()
  const counting = collection?.counting ?? false
  // Each printing is counted apart, so counting shows them all.
  const grouped = onePerCard === undefined ? undefined : onePerCard && !counting

  useEffect(() => {
    window.api.getSetting('onePerCard').then(
      (value) => setOnePerCard(value === 'on'),
      (reason: unknown) => {
        setOnePerCard(false)
        setSettingError(String(reason))
      },
    )
  }, [])

  function changeOnePerCard(on: boolean) {
    setOnePerCard(on)
    window.api.setSetting('onePerCard', on ? 'on' : 'off').then(
      () => setSettingError(undefined),
      (reason: unknown) => setSettingError(String(reason)),
    )
  }

  useEffect(() => {
    window.api.getFilterOptions().then(setOptions, (reason: unknown) => setError(String(reason)))
  }, [dataVersion])

  useEffect(() => {
    if (grouped === undefined) return
    // An answer that arrives after the next search started is out of date.
    let current = true
    const search: Promise<Omit<Results, 'search'>> = grouped
      ? window.api.searchGroups(query)
      : window.api.searchCards(query).then((cards) => ({ cards }))
    search.then(
      (found) => {
        if (!current) return
        setResults((last) => ({ ...found, search: (last?.search ?? 0) + 1 }))
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [query, dataVersion, grouped])

  const change = (changes: Partial<CardQuery>) => onQuery((last) => ({ ...last, ...changes }))
  const count = results?.cards.length ?? 0
  const narrow = layout !== 'cards'
  const filters = countFilters(query)

  return (
    <div className={narrow ? 'browser narrow' : 'browser'}>
      <aside aria-label="Filters" hidden={narrow}>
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
          <label
            title={
              counting
                ? 'Not while you count your cards, because each printing is counted apart'
                : 'Show each card once, and not once for every rarity and set'
            }
          >
            <input
              type="checkbox"
              checked={onePerCard ?? false}
              disabled={onePerCard === undefined || counting}
              onChange={(event) => changeOnePerCard(event.target.checked)}
            />
            One per card
          </label>
          <label title="Count the cards you own, below each card">
            <input
              type="checkbox"
              checked={counting}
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
            {results && countLabel(count, 'card')}
            {results?.matching !== undefined && ` (${countLabel(results.matching, 'printing')})`}
          </span>
        </div>
        {narrow && filters > 0 && (
          <div className="row filters-used">
            <span title="Filters can be changed in the layout “Cards”">
              {countLabel(filters, 'filter')} used
            </span>
            <button type="button" onClick={() => change(NO_FILTERS)}>
              Clear filters
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {settingError && (
          <p role="alert">“One per card” could not be read or saved. {settingError}</p>
        )}
        {counting && <LostCopies key={dataVersion} />}
        {results && count === 0 && <p>No cards match. Try removing a filter.</p>}
        {results && count > 0 && (
          <CardGrid
            cards={results.cards}
            grouped={results.matching !== undefined}
            search={results.search}
            layout={layout}
            onOpen={onOpen}
          />
        )}
      </div>
    </div>
  )
}
