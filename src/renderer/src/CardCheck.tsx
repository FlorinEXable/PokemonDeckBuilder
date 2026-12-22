import { useState, type FormEvent } from 'react'
import { cardImageUrl, type CardMatch } from '../../shared/api'

const LABELS = { legal: 'Legal', 'not-yet-legal': 'Not legal yet', 'not-legal': 'Not legal' }

/** Looks up a card by name, to try the legality rules and saved pictures. */
export function CardCheck() {
  const [name, setName] = useState('')
  const [matches, setMatches] = useState<CardMatch[]>()
  const [error, setError] = useState<string>()

  async function search(event: FormEvent) {
    event.preventDefault()
    try {
      setMatches(await window.api.findCards(name))
      setError(undefined)
    } catch (reason) {
      setError(String(reason))
    }
  }

  return (
    <section>
      <h2>Check a card in Standard</h2>
      <form className="row" onSubmit={search}>
        <label htmlFor="card-name">Card name</label>
        <input
          id="card-name"
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={!name.trim()}>
          Check
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {matches?.length === 0 && <p>No card has this name.</p>}
      <ul className="matches">
        {matches?.map((card) => (
          <li key={card.id} data-testid={card.id}>
            <Picture card={card} />
            <strong>{card.name}</strong>
            <span>
              {card.setName} {card.number}
            </span>
            <span className={card.legality.status}>{LABELS[card.legality.status]}</span>
            <small>{card.legality.reason}</small>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Picture({ card }: { card: CardMatch }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <div className="picture">No picture available</div>
  return (
    <img
      className="picture"
      src={cardImageUrl(card.id)}
      alt={`${card.name}, ${card.setName} ${card.number}`}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}
