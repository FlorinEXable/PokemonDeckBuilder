import { useContext, useState, type DragEvent, type FocusEvent, type PointerEvent } from 'react'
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
  /**
   * Cards whose − was used. They stay listed at 0 until the pointer and the keyboard focus leave the
   * panel, because the next card would otherwise move under the pointer and lose copies.
   */
  const [reduced, setReduced] = useState<ReadonlyMap<string, DeckCard>>(new Map())
  const inDeck = new Set(deck.cards.map((card) => card.id))
  const shown = [...deck.cards, ...[...reduced.values()].filter((card) => !inDeck.has(card.id))]

  function removeOne(card: DeckCard) {
    setReduced((last) => new Map(last).set(card.id, { ...card, count: 0 }))
    editor?.change(card.id, -1)
  }
  function onPointerLeave(event: PointerEvent) {
    // A click also focuses its button, but only the keyboard makes the focus visible.
    if (!event.currentTarget.querySelector(':focus-visible')) setReduced(new Map())
  }
  function onBlur(event: FocusEvent) {
    const panel = event.currentTarget
    if (!panel.contains(event.relatedTarget) && !panel.matches(':hover')) setReduced(new Map())
  }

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
      onPointerLeave={onPointerLeave}
      onBlur={onBlur}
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
      {shown.length === 0 && <p>Add cards with their + button, or drag them here.</p>}
      {groupDeck(shown).map(({ kind, count, cards }) => {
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
                  <Copies card={card} onRemove={() => removeOne(card)} />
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

function Copies({ card, onRemove }: { card: DeckCard; onRemove: () => void }) {
  const editor = useContext(DeckContext)
  const name = `${card.name}, ${card.setName} ${card.number}`
  return (
    <div className="row deck-copies">
      <button
        type="button"
        aria-label={`Remove one ${name}`}
        // Not `disabled`, which would drop the keyboard focus.
        aria-disabled={card.count === 0}
        onClick={() => card.count > 0 && onRemove()}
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
