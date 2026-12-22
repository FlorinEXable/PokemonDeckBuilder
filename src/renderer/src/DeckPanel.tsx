import { useContext, useState, type DragEvent } from 'react'
import { countCards, DECK_SIZE, groupDeck } from '../../core/deck'
import { MAX_COPIES, type Deck, type DeckCard } from '../../shared/decks'
import { CardPicture } from './CardPicture'
import { DeckContext, DRAG_TYPE } from './deckContext'
import { kindLabel, LEGALITY_LABELS } from './labels'

interface Props {
  deck: Deck
  error: string | undefined
  onOpen: (id: string) => void
  onClose: () => void
}

/** The open deck beside the cards. Cards can be dropped anywhere on it. */
export function DeckPanel({ deck, error, onOpen, onClose }: Props) {
  const editor = useContext(DeckContext)
  const [view, setView] = useState<'list' | 'images'>('list')
  const [dropping, setDropping] = useState(false)

  function onDragOver(event: DragEvent) {
    if (!event.dataTransfer.types.includes(DRAG_TYPE)) return
    // Allows dropping here.
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDropping(true)
  }
  function onDragLeave(event: DragEvent) {
    // Also fires when moving to something inside the panel.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false)
  }
  function onDrop(event: DragEvent) {
    setDropping(false)
    const id = event.dataTransfer.getData(DRAG_TYPE)
    if (!id) return
    event.preventDefault()
    editor?.change(id, 1)
  }

  const viewButton = (name: typeof view, label: string) => (
    <button type="button" aria-pressed={view === name} onClick={() => setView(name)}>
      {label}
    </button>
  )

  return (
    <section
      className={dropping ? 'deck-panel dropping' : 'deck-panel'}
      aria-label="Deck"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="row deck-title">
        <h2 title={deck.name}>{deck.name}</h2>
        <button type="button" onClick={onClose}>
          Close deck
        </button>
      </div>
      <div className="row deck-title">
        <span role="status" data-testid="deck-count">
          {countCards(deck.cards)} of {DECK_SIZE} cards
        </span>
        <div className="row" role="group" aria-label="View">
          {viewButton('list', 'List')}
          {viewButton('images', 'Images')}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {deck.cards.length === 0 && <p>Add cards with their + button, or drag them here.</p>}
      {groupDeck(deck.cards).map(({ kind, count, cards }) => {
        const title = kind === null ? 'Not in the card data' : kindLabel(kind)
        return (
          <section key={title} aria-label={title}>
            <h3>
              {title} ({count})
            </h3>
            <ul className={view === 'list' ? 'deck-list' : 'deck-images'}>
              {cards.map((card) => (
                <li key={card.id} data-testid={`deck-${card.id}`}>
                  <button
                    type="button"
                    className="open-card"
                    aria-label={`${card.name}, ${card.setName} ${card.number}`}
                    disabled={card.missing}
                    onClick={() => onOpen(card.id)}
                  >
                    {view === 'images' && <CardPicture card={card} />}
                    <strong title={card.name}>{card.name}</strong>
                    <CardFacts card={card} />
                  </button>
                  <Copies card={card} />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </section>
  )
}

function CardFacts({ card }: { card: DeckCard }) {
  const { status, reason } = card.legality
  return (
    <span title={`${card.setName} ${card.number}`}>
      {card.setCode ?? card.setName} {card.number}
      {status !== 'legal' && !card.missing && (
        <>
          <span className="dot"> · </span>
          <span className={status} title={reason}>
            {LEGALITY_LABELS[status]}
          </span>
        </>
      )}
    </span>
  )
}

function Copies({ card }: { card: DeckCard }) {
  const editor = useContext(DeckContext)
  const name = `${card.name}, ${card.setName} ${card.number}`
  return (
    <div className="row deck-copies">
      <button
        type="button"
        aria-label={`Remove one ${name}`}
        onClick={() => editor?.change(card.id, -1)}
      >
        −
      </button>
      <span data-testid="copies">{card.count}</span>
      <button
        type="button"
        aria-label={`Add one ${name}`}
        disabled={card.missing || card.count >= MAX_COPIES}
        onClick={() => editor?.change(card.id, 1)}
      >
        +
      </button>
    </div>
  )
}
