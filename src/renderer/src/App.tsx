import { useCallback, useEffect, useState } from 'react'
import type { AppStatus, CardStatus } from '../../shared/api'
import { CardBrowser } from './CardBrowser'
import { CardUpdate } from './CardUpdate'
import { PictureFolder } from './PictureFolder'

type Screen = 'browse' | 'data'

export function App() {
  const [status, setStatus] = useState<AppStatus>()
  const [cardStatus, setCardStatus] = useState<CardStatus>()
  const [chosen, setChosen] = useState<Screen>()

  useEffect(() => {
    window.api.getStatus().then(setStatus, console.error)
  }, [])

  const showCards = useCallback((next: CardStatus) => {
    setCardStatus(next)
    // Decided once: the first download should not take its own summary off the screen.
    setChosen((last) => last ?? (next.cards > 0 ? 'browse' : 'data'))
  }, [])

  const screen = chosen ?? 'data'
  const hasCards = !!cardStatus?.cards
  const tab = (name: Screen, label: string, disabled = false) => (
    <button
      type="button"
      aria-current={screen === name ? 'page' : undefined}
      disabled={disabled}
      onClick={() => setChosen(name)}
    >
      {label}
    </button>
  )

  // Both screens stay loaded, to keep the search, the scroll position and a running update.
  return (
    <>
      <header>
        <h1>Pokemon Deck Builder</h1>
        <nav className="row">
          {tab('browse', 'Browse cards', !hasCards)}
          {tab('data', 'Card data')}
        </nav>
      </header>
      {hasCards && (
        <main className="browse-screen" hidden={screen !== 'browse'}>
          <CardBrowser dataVersion={cardStatus.lastUpdate?.finishedAt ?? ''} />
        </main>
      )}
      <main className="data-screen" hidden={screen !== 'data'}>
        <CardUpdate onStatus={showCards} />
        <PictureFolder />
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
    </>
  )
}
