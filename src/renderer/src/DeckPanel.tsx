import {
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
} from 'react'
import { countCards, DECK_SIZE, groupDeck } from '../../core/deck'
import {
  MAX_COPIES,
  type Deck,
  type DeckCard,
  type DeckProblem,
  type RotationWarning,
} from '../../shared/decks'
import { CardPicture } from './CardPicture'
import { DeckContext, DRAG_TYPE } from './deckContext'
import { DeckPriceSummary } from './DeckPriceSummary'
import { DeckVersions } from './DeckVersions'
import { ExportDeck } from './ExportDeck'
import { formatDate, kindLabel, LEGALITY_LABELS } from './labels'
import { MissingCards } from './MissingCards'
import { SwapPrinting } from './SwapPrinting'

interface Props {
  deck: Deck
  error: string | undefined
  /** Whether the panel is on screen. */
  active: boolean
  onOpen: (id: string) => void
  onClose: () => void
}

/** The open deck beside the cards. Cards can be dropped anywhere on it. */
export function DeckPanel({ deck, error, active, onOpen, onClose }: Props) {
  const editor = useContext(DeckContext)
  const [view, setView] = useState<'list' | 'images'>('list')
  /** Shown in place of the cards: the versions, the text to export, the missing cards, or the printings for the card with this id. */
  const [instead, setInstead] = useState<'versions' | 'export' | 'missing' | { swap: string }>()
  const [dropping, setDropping] = useState(false)
  const contents = useRef<HTMLDivElement>(null)
  /** Where the list of cards was scrolled to before something took its place. */
  const place = useRef(0)
  /**
   * Cards whose − was used. They stay listed at 0 until the pointer and the keyboard focus leave the
   * panel, because the next card would otherwise move under the pointer and lose copies.
   */
  const [reduced, setReduced] = useState<ReadonlyMap<string, DeckCard>>(new Map())
  const inDeck = new Set(deck.cards.map((card) => card.id))
  const shown = [...deck.cards, ...[...reduced.values()].filter((card) => !inDeck.has(card.id))]

  const swapping =
    typeof instead === 'object' ? deck.cards.find((card) => card.id === instead.swap) : undefined

  const showsCards = typeof instead !== 'string' && !swapping
  useLayoutEffect(() => {
    contents.current!.scrollTop = showsCards ? place.current : 0
  }, [showsCards])

  function showInstead(next: typeof instead) {
    if (showsCards) place.current = contents.current!.scrollTop
    setInstead(next)
  }
  /** Returns to the cards, with the keyboard focus just before them. */
  function showCards() {
    setInstead(undefined)
    setReduced(new Map())
    contents.current?.focus({ preventScroll: true })
  }
  function undo() {
    if (swapping) setInstead(undefined)
    editor?.undo()
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!active || event.key.toLowerCase() !== 'z' || !event.ctrlKey) return
    // Holding the keys takes back one change, because there is no redo.
    if (event.shiftKey || event.altKey || event.repeat) return
    // A text field has its own undo.
    const field = event.target instanceof Element && event.target.closest('input, textarea')
    if (field && !field.matches('[type="checkbox"]')) return
    event.preventDefault()
    undo()
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  function onEscape(event: ReactKeyboardEvent) {
    if (event.key !== 'Escape' || showsCards) return
    // The card page beside the panel would close too.
    event.stopPropagation()
    showCards()
  }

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

  const insteadButton = (name: 'versions' | 'export' | 'missing', label: string) => (
    <button
      type="button"
      aria-pressed={instead === name}
      onClick={() => showInstead(instead === name ? undefined : name)}
    >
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
      onKeyDown={onEscape}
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
      <div className="row deck-title deck-tools">
        <button
          type="button"
          title="Undo the last change of the cards (Ctrl+Z)"
          // Not `disabled`, which would drop the keyboard focus.
          aria-disabled={!deck.canUndo}
          onClick={() => deck.canUndo && undo()}
        >
          Undo
        </button>
        <div className="row">
          {insteadButton('missing', 'Missing')}
          {insteadButton('versions', 'Versions')}
          {insteadButton('export', 'Export')}
        </div>
      </div>
      <Problems problems={deck.problems} rotation={deck.rotation} />
      <DeckPriceSummary deck={deck} />
      {error && <p role="alert">{error}</p>}
      <div ref={contents} className="deck-contents" tabIndex={-1}>
        {instead === 'versions' ? (
          <DeckVersions
            deckId={deck.id}
            onRestore={(versionId) => {
              editor?.restore(versionId)
              showCards()
            }}
          />
        ) : instead === 'export' ? (
          <ExportDeck deck={deck} />
        ) : instead === 'missing' ? (
          <MissingCards deck={deck} />
        ) : swapping ? (
          <SwapPrinting
            card={swapping}
            onSwap={(newCardId) => {
              editor?.swap(swapping.id, newCardId)
              showCards()
            }}
            onCancel={showCards}
          />
        ) : (
          <>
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
                          <CardFacts card={card} problems={deck.problems} />
                        </button>
                        <Copies
                          card={card}
                          onRemove={() => removeOne(card)}
                          onSwap={() => showInstead({ swap: card.id })}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </>
        )}
      </div>
    </section>
  )
}

/**
 * Why the deck cannot be played yet, and what coming rule changes take from it. Its height never changes, because the cards below would
 * otherwise move under the pointer between two clicks.
 */
function Problems({
  problems,
  rotation,
}: {
  problems: DeckProblem[]
  rotation: RotationWarning[]
}) {
  return (
    // The keyboard can scroll it.
    <section className="deck-problems" aria-label="Deck check" tabIndex={0}>
      {problems.length === 0 ? (
        <strong className="legal">Ready to play in Standard</strong>
      ) : (
        <>
          <strong className="not-legal">Not ready to play in Standard</strong>
          <ul>
            {problems.map(({ message }) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </>
      )}
      {rotation.map(({ from, cards }) => (
        <div key={from} className="not-yet-legal">
          Not legal from {formatDate(from)}: {cards.join(', ')}.
        </div>
      ))}
    </section>
  )
}

function CardFacts({ card, problems }: { card: DeckCard; problems: DeckProblem[] }) {
  const { status, reason } = card.legality
  const tooMany = problems.find(
    ({ rule, cardIds }) =>
      (rule === 'same-name' || rule === 'ace-spec') && cardIds.includes(card.id),
  )
  return (
    <span title={`${card.setName} ${card.number}`}>
      {card.setCode ?? card.setName} {card.number}
      <span className="deck-flags">
        {status !== 'legal' && !card.missing && (
          <>
            <span className="dot"> · </span>
            <span className={status} title={reason}>
              {LEGALITY_LABELS[status]}
            </span>
          </>
        )}
        {tooMany && (
          <>
            <span className="dot"> · </span>
            <span className="not-legal" title={tooMany.message}>
              Too many
            </span>
          </>
        )}
      </span>
    </span>
  )
}

interface CopiesProps {
  card: DeckCard
  onRemove: () => void
  onSwap: () => void
}

function Copies({ card, onRemove, onSwap }: CopiesProps) {
  const editor = useContext(DeckContext)
  const name = `${card.name}, ${card.setName} ${card.number}`
  return (
    <div className="row deck-copies">
      {card.hasOtherPrintings && card.count > 0 && (
        <button
          type="button"
          className="swap"
          aria-label={`Swap printing of ${name}`}
          title="Use another printing"
          onClick={onSwap}
        >
          ⇄
        </button>
      )}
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
