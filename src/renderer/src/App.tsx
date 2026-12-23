import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import type { AppStatus, CardStatus } from '../../shared/api'
import { EMPTY_QUERY, type CardFilters } from '../../shared/browse'
import type { MatchupDecks } from './boardDecks'
import { BoardScreen } from './BoardScreen'
import { CardBrowser } from './CardBrowser'
import { CardPage } from './CardPage'
import { CardUpdate } from './CardUpdate'
import { Catalog } from './Catalog'
import { CollectionContext, useCollection } from './collectionContext'
import { CustomRules } from './CustomRules'
import { DeckContext, useDeck } from './deckContext'
import { DECK_LAYOUTS, LAYOUT_LABELS, useDeckLayout, type DeckLayout } from './deckLayout'
import { DeckList } from './DeckList'
import { DeckPanel } from './DeckPanel'
import { FormatContext, STANDARD, useRuleSets } from './formatContext'
import { FormatRules } from './FormatRules'
import { MatchupsScreen } from './MatchupsScreen'
import { OddsScreen } from './OddsScreen'
import { PictureFolder } from './PictureFolder'
import { PracticeScreen } from './PracticeScreen'
import { PriceContext } from './priceContext'
import { PriceDownload } from './PriceDownload'

type Screen =
  | 'browse'
  | 'pokemon'
  | 'sets'
  | 'decks'
  | 'odds'
  | 'practice'
  | 'matchups'
  | 'board'
  | 'format'
  | 'rules'
  | 'data'

export function App() {
  const [status, setStatus] = useState<AppStatus>()
  const [cardStatus, setCardStatus] = useState<CardStatus>()
  const [chosen, setChosen] = useState<Screen>()
  const [query, setQuery] = useState(EMPTY_QUERY)
  /** The decks that a matchup put on the board last. */
  const [boardDecks, setBoardDecks] = useState<MatchupDecks>()
  /** The card on screen is the last one. Back returns to the one before it. */
  const [openCards, setOpenCards] = useState<string[]>([])
  /** What opened the first card, to return the keyboard focus there. */
  const opener = useRef<Element>(null)
  /** Increases when the user changes the format rules. */
  const [rulesVersion, setRulesVersion] = useState(0)
  const rulesChanged = useCallback(() => setRulesVersion((last) => last + 1), [])
  const ruleSets = useRuleSets(rulesChanged)
  const activeRules = ruleSets.list.find(({ active }) => active)
  const [priceVersion, setPriceVersion] = useState(0)
  const pricesChanged = useCallback(() => setPriceVersion((last) => last + 1), [])
  /** Changes when the stored cards or their legality do. */
  const dataVersion = `${cardStatus?.lastUpdate?.finishedAt ?? ''} ${rulesVersion}`
  const deck = useDeck(dataVersion)
  const collection = useCollection(dataVersion)
  const deckLayout = useDeckLayout()
  const layout = deck.deck ? deckLayout.layout : 'cards'
  /** Whether the filters cover the narrow card list. Beside a wide list they are always visible. */
  const [filtersOpen, setFiltersOpen] = useState(false)
  // Otherwise they would cover the list when it returns.
  if (filtersOpen && layout !== 'deck') setFiltersOpen(false)
  const columns = useRef<HTMLDivElement>(null)
  /** How far the card page was scrolled before the layout changed, as a part of its height. */
  const cardPlace = useRef<number>(undefined)
  /** Whether the last single click changed the width of the columns. */
  const moved = useRef(false)

  useEffect(() => {
    window.api.getStatus().then(setStatus, console.error)
  }, [])

  const showCards = useCallback((next: CardStatus) => {
    setCardStatus(next)
    // Decided once: the first download should not take its own summary off the screen.
    setChosen((last) => last ?? (next.cards > 0 ? 'browse' : 'data'))
  }, [])

  const openFirst = useCallback((id: string) => {
    opener.current = document.activeElement
    setOpenCards([id])
  }, [])
  const openNext = (id: string) =>
    setOpenCards((last) => (last.at(-1) === id ? last : [...last, id]))
  const replaceCard = (id: string) =>
    setOpenCards((last) => {
      const before = last.slice(0, -1)
      // Otherwise Back would seem to do nothing.
      return before.at(-1) === id ? before : [...before, id]
    })
  const goBack = () => setOpenCards((last) => last.slice(0, -1))

  const card = openCards.at(-1)
  useLayoutEffect(() => {
    if (card !== undefined) return
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true })
    opener.current = null
  }, [card])

  function changeLayout(next: DeckLayout) {
    const page = columns.current!.querySelector('.card-screen')
    if (page?.scrollHeight) cardPlace.current = page.scrollTop / page.scrollHeight
    deckLayout.change(next)
  }
  // Another place in the page scrolls an element to the top. The card grid and the deck restore their
  // own position.
  useLayoutEffect(() => {
    const page = columns.current?.querySelector('.card-screen')
    if (page && cardPlace.current !== undefined)
      page.scrollTop = cardPlace.current * page.scrollHeight
    cardPlace.current = undefined
  }, [layout])

  const sideOpen = card !== undefined || layout !== 'deck-only'
  useLayoutEffect(() => {
    moved.current = true
  }, [layout, sideOpen])
  /** The second click of a double click must not reach what moved under the pointer. */
  function onClickCapture(event: MouseEvent) {
    if (event.detail <= 1) moved.current = false
    else if (moved.current) event.stopPropagation()
  }

  function browse(filters: Partial<CardFilters>) {
    setQuery({ ...EMPTY_QUERY, ...filters })
    setOpenCards([])
    setChosen('browse')
    // Otherwise the chosen cards would not be on screen.
    setFiltersOpen(false)
    if (layout === 'deck-only') changeLayout('deck')
  }

  function openDeck(id: number) {
    deck.open(id)
    setChosen('browse')
  }

  const screen = chosen ?? 'data'
  const hasCards = !!cardStatus?.cards
  const tab = (name: Screen, label: string, disabled = false) => (
    <button
      type="button"
      aria-current={screen === name ? 'page' : undefined}
      disabled={disabled}
      onClick={() => {
        setChosen(name)
        if (name === 'browse') setOpenCards([])
      }}
    >
      {label}
    </button>
  )

  // The keys keep the search, the open card and the state of the deck when the layout changes the order.
  const side = layout === 'cards' ? '' : ' side'
  const cardViews = [
    <main
      key="browser"
      className={`browse-screen${side}`}
      hidden={card !== undefined || layout === 'deck-only'}
    >
      <CardBrowser
        dataVersion={dataVersion}
        query={query}
        layout={layout}
        active={screen === 'browse' && card === undefined}
        filtersOpen={filtersOpen}
        onFiltersOpen={setFiltersOpen}
        onQuery={setQuery}
        onOpen={openFirst}
      />
    </main>,
    // It takes the place of the card list. In "Deck only", the side is open just for the card page.
    card !== undefined && (
      <main key="card" className={`card-screen${side}`}>
        <CardPage
          key={`${openCards.length} ${card}`}
          id={card}
          dataVersion={dataVersion}
          active={screen === 'browse'}
          onOpen={openNext}
          onReplace={replaceCard}
          onBack={goBack}
        />
      </main>
    ),
  ]
  const deckView = deck.deck ? (
    <DeckPanel
      key={`deck ${deck.deck.id}`}
      deck={deck.deck}
      error={deck.error}
      layout={layout}
      active={screen === 'browse'}
      onShowCards={() => changeLayout('deck')}
      onOpen={card === undefined ? openFirst : openNext}
      onClose={() => deck.open(undefined)}
    />
  ) : (
    deck.error && (
      <p key="deck error" className="deck-panel" role="alert">
        The deck could not be opened. {deck.error}
      </p>
    )
  )

  // All screens stay loaded, to keep the search, the scroll position and running downloads.
  return (
    <FormatContext value={activeRules?.name ?? STANDARD}>
      <PriceContext value={priceVersion}>
        <header>
          <h1>Pokemon Deck Builder</h1>
          <nav className="row">
            {tab('browse', 'Browse cards', !hasCards)}
            {tab('pokemon', 'Pokémon', !hasCards)}
            {tab('sets', 'Sets', !hasCards)}
            {tab('decks', 'Decks', !hasCards)}
            {tab('odds', 'Odds', !hasCards)}
            {tab('practice', 'Practice', !hasCards)}
            {tab('matchups', 'Matchups', !hasCards)}
            {tab('board', 'Board', !hasCards)}
            {tab('format', 'Rotation', !hasCards)}
            {tab('rules', 'Custom rules', !hasCards)}
            {tab('data', 'Card data')}
          </nav>
          {ruleSets.list.length > 0 && (
            <label className="rules-in-use">
              Rules{' '}
              <select
                aria-label="Rules in use"
                value={activeRules?.id ?? ''}
                onChange={(event) => void ruleSets.choose(Number(event.target.value) || null)}
              >
                <option value="">{STANDARD}</option>
                {ruleSets.list.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        {/* The Custom rules screen shows it beside the rules. */}
        {screen !== 'rules' && ruleSets.error && (
          <p className="rules-error" role="alert">
            The tournament rules could not be read or changed. {ruleSets.error}
          </p>
        )}
        {hasCards && (
          <>
            <CollectionContext value={collection.editor}>
              <DeckContext value={deck.editor}>
                {screen === 'browse' && collection.error && (
                  <p className="collection-error" role="alert">
                    Your collection could not be read or saved. {collection.error}
                  </p>
                )}
                <div className="workspace" hidden={screen !== 'browse'}>
                  {deck.deck && (
                    <div className="row layout-bar">
                      {deckLayout.error && (
                        <span role="alert">
                          The layout could not be read or saved. {deckLayout.error}
                        </span>
                      )}
                      <div className="row" role="group" aria-label="Layout">
                        {DECK_LAYOUTS.map((name) => (
                          <button
                            key={name}
                            type="button"
                            title={LAYOUT_LABELS[name].title}
                            aria-pressed={layout === name}
                            onClick={() => layout !== name && changeLayout(name)}
                          >
                            {LAYOUT_LABELS[name].label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div ref={columns} className="workspace-columns" onClickCapture={onClickCapture}>
                    {layout === 'cards' ? [...cardViews, deckView] : [deckView, ...cardViews]}
                  </div>
                </div>
              </DeckContext>
            </CollectionContext>
            {(['pokemon', 'sets'] as const).map((show) => (
              <main key={show} className="catalog-screen" hidden={screen !== show}>
                <Catalog show={show} dataVersion={dataVersion} onChoose={browse} />
              </main>
            ))}
            <main className="catalog-screen" hidden={screen !== 'decks'}>
              <DeckList
                active={screen === 'decks'}
                openDeck={deck.deck}
                dataVersion={dataVersion}
                onOpen={openDeck}
                onChange={deck.reload}
              />
            </main>
            <main className="catalog-screen" hidden={screen !== 'odds'}>
              <OddsScreen
                deck={deck.deck}
                error={deck.error}
                onChooseDeck={() => setChosen('decks')}
              />
            </main>
            <main className="catalog-screen" hidden={screen !== 'practice'}>
              <PracticeScreen
                deck={deck.deck}
                error={deck.error}
                onChooseDeck={() => setChosen('decks')}
              />
            </main>
            <main className="catalog-screen" hidden={screen !== 'matchups'}>
              <MatchupsScreen
                active={screen === 'matchups'}
                deck={deck.deck}
                error={deck.error}
                dataVersion={dataVersion}
                onChooseDeck={() => setChosen('decks')}
                onBoard={(decks) => {
                  setBoardDecks(decks)
                  setChosen('board')
                }}
              />
            </main>
            <main className="board-main" hidden={screen !== 'board'}>
              <BoardScreen
                active={screen === 'board'}
                dataVersion={dataVersion}
                decks={boardDecks}
              />
            </main>
            <main className="catalog-screen" hidden={screen !== 'format'}>
              <FormatRules
                active={screen === 'format'}
                dataVersion={dataVersion}
                onOpenDeck={openDeck}
                onChange={rulesChanged}
              />
            </main>
            <main className="catalog-screen" hidden={screen !== 'rules'}>
              <CustomRules
                active={screen === 'rules'}
                dataVersion={dataVersion}
                ruleSets={ruleSets}
                onShowLegal={() => browse({ legality: ['legal'] })}
              />
            </main>
          </>
        )}
        <main className="data-screen" hidden={screen !== 'data'}>
          <CardUpdate onStatus={showCards} />
          <PriceDownload hasCards={hasCards} dataVersion={dataVersion} onChange={pricesChanged} />
          <PictureFolder hasCards={hasCards} />
          {status && (
            <section>
              <h2>Details</h2>
              <dl>
                <dt>App</dt>
                <dd>{status.appVersion}</dd>
                <dt>Electron</dt>
                <dd>{status.electronVersion}</dd>
                <dt>SQLite</dt>
                <dd>{status.sqliteVersion}</dd>
                <dt>Card data version</dt>
                <dd>{status.cardsDbVersion}</dd>
                <dt>Your data version</dt>
                <dd>{status.userDbVersion}</dd>
                <dt>Data folder</dt>
                <dd>{status.dataFolder}</dd>
              </dl>
            </section>
          )}
        </main>
      </PriceContext>
    </FormatContext>
  )
}
