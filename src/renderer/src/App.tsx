import { useEffect, useState } from 'react'
import type { AppStatus } from '../../shared/api'
import { CardCheck } from './CardCheck'
import { CardUpdate } from './CardUpdate'

/** Plain phase 1 screen. The card browser replaces it in phase 2. */
export function App() {
  const [status, setStatus] = useState<AppStatus>()
  const [hasCards, setHasCards] = useState(false)

  useEffect(() => {
    window.api.getStatus().then(setStatus, console.error)
  }, [])

  return (
    <main>
      <h1>Pokemon Deck Builder</h1>
      <CardUpdate onCardsChange={setHasCards} />
      {hasCards && <CardCheck />}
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
  )
}
