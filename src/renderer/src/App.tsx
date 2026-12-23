import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AppStatus, CardStatus } from '../../shared/api'
import { EMPTY_QUERY, type CardFilters } from '../../shared/browse'
import { CardBrowser } from './CardBrowser'
import { CardPage } from './CardPage'
import { CardUpdate } from './CardUpdate'
import { Catalog } from './Catalog'
import { CollectionContext, useCollection } from './collectionContext'
import { DamageScreen } from './DamageScreen'
import { DeckContext, useDeck } from './deckContext'
import { DeckList } from './DeckList'
import { DeckPanel } from './DeckPanel'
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
  | 'damage'
  | 'format'
  | 'data'

export function App() {
  const [status, setStatus] = useState<AppStatus>()
  const [cardStatus, setCardStatus] = useState<CardStatus>()
  const [chosen, setChosen] = useState<Screen>()
  const [query, setQuery] = useState(EMPTY_QUERY)
  /** The card on screen is the last one. Back returns to the one before it. */
  const [openCards, setOpenCards] = useState<string[]>([])
  /** What opened the first card, to return the keyboard focus there. */
  const opener = useRef<Element>(null)
  /** Increases when the user changes the format rules. */
  const [rulesVersion, setRulesVersion] = useState(0)
  const [priceVersion, setPriceVersion] = useState(0)
  const pricesChanged = useCallback(() => setPriceVersion((last) => last + 1), [])
  /** Changes when the stored cards or their legality do. */
  const dataVersion = `${cardStatus?.lastUpdate?.finishedAt ?? ''} ${rulesVersion}`
  const deck = useDeck(dataVersion)
  const collection = useCollection(dataVersion)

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

  function browse(filters: Partial<CardFilters>) {
    setQuery({ ...EMPTY_QUERY, ...filters })
    setOpenCards([])
    setChosen('browse')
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

  // All screens stay loaded, to keep the search, the scroll position and running downloads.
  return (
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
          {tab('damage', 'Damage', !hasCards)}
          {tab('format', 'Rotation', !hasCards)}
          {tab('data', 'Card data')}
        </nav>
      </header>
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
                <main className="browse-screen" hidden={card !== undefined}>
                  <CardBrowser
                    dataVersion={dataVersion}
                    query={query}
                    onQuery={setQuery}
                    onOpen={openFirst}
                  />
                </main>
                {card !== undefined && (
                  <main className="card-screen">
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
                )}
                {!deck.deck && deck.error && (
                  <p className="deck-panel" role="alert">
                    The deck could not be opened. {deck.error}
                  </p>
                )}
                {deck.deck && (
                  <DeckPanel
                    key={deck.deck.id}
                    deck={deck.deck}
                    error={deck.error}
                    active={screen === 'browse'}
                    onOpen={card === undefined ? openFirst : openNext}
                    onClose={() => deck.open(undefined)}
                  />
                )}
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
            />
          </main>
          <main className="catalog-screen" hidden={screen !== 'damage'}>
            <DamageScreen active={screen === 'damage'} deck={deck.deck} dataVersion={dataVersion} />
          </main>
          <main className="catalog-screen" hidden={screen !== 'format'}>
            <FormatRules
              active={screen === 'format'}
              dataVersion={dataVersion}
              onOpenDeck={openDeck}
              onChange={() => setRulesVersion((last) => last + 1)}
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
  )
}
