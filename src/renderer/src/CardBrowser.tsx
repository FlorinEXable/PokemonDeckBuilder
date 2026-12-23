import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import {
  countFilters,
  type CardListItem,
  type CardQuery,
  type CardSort,
  type FilterOptions,
  type GroupedCard,
} from '../../shared/browse'
import { DECK_CARD_DRAG, useCardDrop } from './cardDrop'
import { CardFilters } from './CardFilters'
import { CardGrid } from './CardGrid'
import { CollectionContext } from './collectionContext'
import { DeckContext } from './deckContext'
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
  /** Whether it is on screen. */
  active: boolean
  /** Whether the filters cover the cards. Only possible when it is narrow. */
  filtersOpen: boolean
  onFiltersOpen: (open: boolean) => void
  onQuery: (change: (last: CardQuery) => CardQuery) => void
  onOpen: (id: string) => void
}

/** Searches the stored cards as you type. A card of the deck that is dropped here loses a copy. */
export function CardBrowser({
  dataVersion,
  query,
  layout,
  active,
  filtersOpen,
  onFiltersOpen,
  onQuery,
  onOpen,
}: Props) {
  const collection = useContext(CollectionContext)
  const deck = useContext(DeckContext)
  const { dropping, handlers } = useCardDrop(DECK_CARD_DRAG, (id) => deck?.change(id, -1))
  const filtersButton = useRef<HTMLButtonElement>(null)
  const filtersPanel = useRef<HTMLElement>(null)
  /** How far the filters over the cards are scrolled. Kept while they are closed. */
  const filtersPlace = useRef(0)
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

  useLayoutEffect(() => {
    if (filtersPanel.current) filtersPanel.current.scrollTop = filtersPlace.current
  }, [filtersOpen])

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !active || !filtersOpen || event.defaultPrevented) return
    // The search field would lose its text, and a card page would close.
    event.preventDefault()
    // The focus would disappear with the filters.
    if (filtersPanel.current?.contains(document.activeElement)) filtersButton.current?.focus()
    onFiltersOpen(false)
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const change = (changes: Partial<CardQuery>) => onQuery((last) => ({ ...last, ...changes }))
  const count = results?.cards.length ?? 0
  const narrow = layout !== 'cards'
  const filters = countFilters(query)

  const cardFilters = options && <CardFilters options={options} query={query} onChange={change} />
  const searchTextBox = (
    <label>
      <input
        type="checkbox"
        checked={query.searchCardText}
        onChange={(event) => change({ searchCardText: event.target.checked })}
      />
      Attacks and text too
    </label>
  )
  const countingBox = (
    <label title="Count the cards you own, below each card">
      <input
        type="checkbox"
        checked={counting}
        disabled={!collection}
        onChange={(event) => collection?.setCounting(event.target.checked)}
      />
      Count my cards
    </label>
  )

  return (
    <div
      className={`browser${narrow ? ' narrow' : ''}${dropping ? ' dropping' : ''}`}
      {...handlers}
    >
      {!narrow && <aside aria-label="Filters">{cardFilters}</aside>}
      <div className="results">
        <div className="row toolbar">
          <input
            type="search"
            aria-label="Search cards"
            placeholder={query.searchCardText ? 'Search cards and their text' : 'Search cards'}
            value={query.text}
            maxLength={200}
            onChange={(event) => change({ text: event.target.value })}
          />
          {!narrow && searchTextBox}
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
          {!narrow && countingBox}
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
          {narrow && (
            <button
              ref={filtersButton}
              type="button"
              className="filters-button"
              aria-expanded={filtersOpen}
              onClick={() => onFiltersOpen(!filtersOpen)}
            >
              Filters{filters > 0 && ` (${filters})`}
            </button>
          )}
          <span role="status" data-testid="result-count">
            {results && countLabel(count, 'card')}
            {results?.matching !== undefined && ` (${countLabel(results.matching, 'printing')})`}
          </span>
        </div>
        {error && <p role="alert">{error}</p>}
        {settingError && (
          <p role="alert">“One per card” could not be read or saved. {settingError}</p>
        )}
        <div className="card-area">
          {narrow && filtersOpen && (
            <aside
              ref={filtersPanel}
              aria-label="Filters"
              onScroll={(event) => {
                filtersPlace.current = event.currentTarget.scrollTop
              }}
            >
              {searchTextBox}
              {countingBox}
              {cardFilters}
            </aside>
          )}
          {/* Not hidden below the filters, which would lose the scroll position. */}
          <div className="card-list" inert={narrow && filtersOpen}>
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
      </div>
    </div>
  )
}
