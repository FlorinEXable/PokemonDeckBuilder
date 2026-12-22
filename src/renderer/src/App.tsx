import { useEffect, useState, type FormEvent } from 'react'
import type { AppStatus } from '../../shared/api'

/** Temporary phase 0 screen: proves the interface, databases and storage work together. */
export function App() {
  const [status, setStatus] = useState<AppStatus>()
  const [saved, setSaved] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string>()

  useEffect(() => {
    Promise.all([window.api.getStatus(), window.api.getSetting('testValue')])
      .then(([nextStatus, value]) => {
        setStatus(nextStatus)
        setSaved(value)
      })
      .catch((reason: unknown) => setError(String(reason)))
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    try {
      await window.api.setSetting('testValue', draft)
      setSaved(await window.api.getSetting('testValue'))
      setDraft('')
      setError(undefined)
    } catch (reason) {
      setError(String(reason))
    }
  }

  return (
    <main>
      <h1>Pokemon Deck Builder</h1>
      <p>The foundation is working. Cards arrive in phase 1.</p>
      {error && <p role="alert">{error}</p>}

      <section>
        <h2>Storage check</h2>
        <form onSubmit={save}>
          <label htmlFor="test-value">Test value</label>
          <input
            id="test-value"
            value={draft}
            maxLength={200}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit" disabled={!draft}>
            Save
          </button>
        </form>
        <p>
          Saved value: <strong data-testid="saved-value">{saved ?? 'none yet'}</strong>
        </p>
      </section>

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
