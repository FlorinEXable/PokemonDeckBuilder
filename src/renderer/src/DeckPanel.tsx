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
  type MouseEvent,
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
import type { DeckLayout } from './deckLayout'
import { DeckPriceSummary } from './DeckPriceSummary'
import { DeckVersions } from './DeckVersions'
import { ExportDeck } from './ExportDeck'
import { countLabel, formatDate, kindLabel, LEGALITY_LABELS } from './labels'
import { MissingCards } from './MissingCards'
import { SwapPrinting } from './SwapPrinting'

interface Props {
  deck: Deck
  error: string | undefined
  /** It has the main area, and not the narrow side, unless this is 'cards'. */
  layout: DeckLayout
  /** Whether the panel is on screen. */
  active: boolean
  onOpen: (id: string) => void
  /** Shows the card list beside the deck. */
  onShowCards: () => void
  onClose: () => void
}

type View = 'list' | 'images'
/** What can be shown besides the cards. An object is the card whose printing is swapped. */
type Extra = 'versions' | 'export' | 'missing' | 'problems' | { swap: string }

/** The open deck, large or in a narrow panel beside the cards. Cards can be dropped anywhere on it. */
export function DeckPanel({ deck, error, layout, active, onOpen, onShowCards, onClose }: Props) {
  const large = layout !== 'cards'
  const editor = useContext(DeckContext)
  const [views, setViews] = useState<{ large: View; narrow: View }>({
    large: 'images',
    narrow: 'list',
  })
  const size = large ? 'large' : 'narrow'
  const view = views[size]
  /** Shown beside the cards, or in place of them when the styles find too little room. */
  const [chosenExtra, setExtra] = useState<Extra>()
  const [dropping, setDropping] = useState(false)
  const contents = useRef<HTMLDivElement>(null)
  const groups = useRef<HTMLDivElement>(null)
  /** How far the cards are scrolled, as a part of their height. Kept while they are hidden. */
  const place = useRef(0)
  const focusCards = useRef(false)
  /** Whether the last single click made the cards move. */
  const moved = useRef(false)
  /**
   * Cards whose − was used. They stay listed at 0 until the pointer and the keyboard focus leave the
   * panel, because the next card would otherwise move under the pointer and lose copies.
   */
  const [reduced, setReduced] = useState<ReadonlyMap<string, DeckCard>>(new Map())
  const inDeck = new Set(deck.cards.map((card) => card.id))
  const shown = [...deck.cards, ...[...reduced.values()].filter((card) => !inDeck.has(card.id))]

  const swapping =
    typeof chosenExtra === 'object' ? shown.find((card) => card.id === chosenExtra.swap) : undefined
  // Otherwise the printings would come back when the card is added again.
  if (typeof chosenExtra === 'object' && !swapping) setExtra(undefined)
  // The narrow panel always shows the problems.
  const extra = chosenExtra === 'problems' && !large ? undefined : chosenExtra

  function savePlace() {
    const { scrollTop, scrollHeight } = contents.current!
    if (scrollHeight > 0) place.current = scrollTop / scrollHeight
  }
  function restorePlace() {
    contents.current!.scrollTop = place.current * contents.current!.scrollHeight
  }
  // Another place in the page scrolls the cards to the top.
  useLayoutEffect(restorePlace, [layout])
  // While a detail hides the cards, they cannot be scrolled back.
  useEffect(() => {
    let hidden = false
    const observer = new ResizeObserver(() => {
      const wasHidden = hidden
      hidden = contents.current!.scrollHeight === 0
      if (hidden) return
      if (wasHidden) restorePlace()
      else savePlace()
    })
    observer.observe(contents.current!)
    observer.observe(groups.current!)
    return () => observer.disconnect()
  }, [])

  // The cards can be hidden until this is drawn, and cannot have the focus before.
  useLayoutEffect(() => {
    if (!focusCards.current) return
    focusCards.current = false
    contents.current!.focus({ preventScroll: true })
  }, [chosenExtra])

  // Beside the cards there are fewer in a row, so this one can have moved out of sight.
  const swapId = swapping?.id
  useLayoutEffect(() => {
    if (swapId === undefined) return
    contents.current!.querySelector('[data-swapping]')?.scrollIntoView({ block: 'nearest' })
  }, [swapId])

  /** Returns to the cards, with the keyboard focus just before them. */
  function showCards() {
    focusCards.current = true
    setExtra(undefined)
    setReduced(new Map())
  }
  function undo() {
    if (swapping) setExtra(undefined)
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
    if (event.key !== 'Escape' || !extra) return
    // The card page beside the panel would close too.
    event.stopPropagation()
    showCards()
  }

  function swap(card: DeckCard) {
    moved.current = true
    setExtra({ swap: card.id })
  }
  /** The second click of a double click must not reach what moved under the pointer. */
  function onClickCapture(event: MouseEvent) {
    if (event.detail <= 1) moved.current = false
    else if (moved.current) event.stopPropagation()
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

  const viewButton = (name: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === name}
      onClick={() => setViews((last) => ({ ...last, [size]: name }))}
    >
      {label}
    </button>
  )
  const extraButton = (name: 'versions' | 'export' | 'missing', label: string) => (
    <button
      type="button"
      aria-pressed={extra === name}
      onClick={() => setExtra(extra === name ? undefined : name)}
    >
      {label}
    </button>
  )

  const title = <h2 title={deck.name}>{deck.name}</h2>
  const closeButton = (
    <button type="button" onClick={onClose}>
      Close deck
    </button>
  )
  const count = (
    <span role="status" data-testid="deck-count">
      {countCards(deck.cards)} of {DECK_SIZE} cards
    </span>
  )
  const viewButtons = (
    <div className="row" role="group" aria-label="View">
      {viewButton('list', 'List')}
      {viewButton('images', 'Images')}
    </div>
  )
  const undoButton = (
    <button
      type="button"
      title="Undo the last change of the cards (Ctrl+Z)"
      // Not `disabled`, which would drop the keyboard focus.
      aria-disabled={!deck.canUndo}
      onClick={() => deck.canUndo && undo()}
    >
      Undo
    </button>
  )
  const extraButtons = (
    <div className="row">
      {extraButton('missing', 'Missing')}
      {extraButton('versions', 'Versions')}
      {extraButton('export', 'Export')}
    </div>
  )

  return (
    <section
      className={`deck-panel${large ? ' large' : ''}${dropping ? ' dropping' : ''}`}
      aria-label="Deck"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onPointerLeave={onPointerLeave}
      onBlur={onBlur}
      onKeyDown={onEscape}
    >
      {large ? (
        <div className="deck-title deck-bar">
          {title}
          <div className="deck-close">{closeButton}</div>
          <div className="deck-facts">
            {count}
            <CheckButton
              deck={deck}
              pressed={extra === 'problems'}
              onClick={() => setExtra(extra === 'problems' ? undefined : 'problems')}
            />
          </div>
          <DeckPriceSummary deck={deck} />
          <div className="row deck-tools">
            {undoButton}
            {extraButtons}
            {viewButtons}
          </div>
        </div>
      ) : (
        <>
          <div className="row deck-title">
            {title}
            {closeButton}
          </div>
          <div className="row deck-title">
            {count}
            {viewButtons}
          </div>
          <div className="row deck-title deck-tools">
            {undoButton}
            {extraButtons}
          </div>
          <Problems problems={deck.problems} rotation={deck.rotation} />
          <DeckPriceSummary deck={deck} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="deck-body" onClickCapture={onClickCapture}>
        <div ref={contents} className="deck-contents" tabIndex={-1} onScroll={savePlace}>
          {shown.length === 0 &&
            (layout === 'deck-only' ? (
              <p>
                This deck is empty.{' '}
                <button
                  type="button"
                  onClick={() => {
                    // This button disappears.
                    contents.current!.focus()
                    onShowCards()
                  }}
                >
                  Show cards to add
                </button>
              </p>
            ) : (
              <p>Add cards with their + button, or drag them here.</p>
            ))}
          <div ref={groups} className={`deck-groups ${view}`}>
            {groupDeck(shown).map(({ kind, count, cards }) => {
              const title = kind === null ? 'Not in the card data' : kindLabel(kind)
              return (
                <section key={title} aria-label={title}>
                  <h3>
                    {title} ({count})
                  </h3>
                  <ul className={view === 'list' ? 'deck-list' : 'deck-images'}>
                    {cards.map((card) => (
                      <li
                        key={card.id}
                        className={card.count === 0 ? 'removed' : undefined}
                        data-testid={`deck-${card.id}`}
                        data-swapping={card.id === swapId || undefined}
                      >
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
                          onSwap={() => swap(card)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
          </div>
        </div>
        {extra && (
          // The key starts each of them at the top.
          <div key={typeof extra === 'string' ? extra : extra.swap} className="deck-extra">
            {extra === 'versions' ? (
              <DeckVersions
                deckId={deck.id}
                onRestore={(versionId) => {
                  editor?.restore(versionId)
                  showCards()
                }}
              />
            ) : extra === 'export' ? (
              <ExportDeck deck={deck} />
            ) : extra === 'missing' ? (
              <MissingCards deck={deck} />
            ) : extra === 'problems' ? (
              <Problems problems={deck.problems} rotation={deck.rotation} />
            ) : (
              swapping && (
                <SwapPrinting
                  card={swapping}
                  onSwap={(newCardId) => {
                    editor?.swap(swapping.id, newCardId)
                    showCards()
                  }}
                  onCancel={showCards}
                />
              )
            )}
          </div>
        )}
      </div>
    </section>
  )
}

interface CheckButtonProps {
  deck: Deck
  pressed: boolean
  onClick: () => void
}

/** The result of the deck check in a few words. It opens the details. */
function CheckButton({ deck, pressed, onClick }: CheckButtonProps) {
  const { problems, rotation } = deck
  return (
    <button
      type="button"
      className={`deck-check ${problems.length ? 'not-legal' : 'legal'}`}
      title={
        rotation.length ? 'Show the deck check and coming rule changes' : 'Show the deck check'
      }
      aria-pressed={pressed}
      onClick={onClick}
    >
      {problems.length ? countLabel(problems.length, 'problem') : 'Ready'}
      {rotation.length > 0 && <span className="not-yet-legal"> · rotation</span>}
    </button>
  )
}

/**
 * Why the deck cannot be played yet, and what coming rule changes take from it. In the narrow panel its
 * height never changes, because the cards below would otherwise move under the pointer between two clicks.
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
  const removed = card.count === 0
  const { status, reason } = card.legality
  const tooMany = problems.find(
    ({ rule, cardIds }) =>
      (rule === 'same-name' || rule === 'ace-spec') && cardIds.includes(card.id),
  )
  return (
    <span title={`${card.setName} ${card.number}`}>
      {card.setCode ?? card.setName} {card.number}
      <span className="deck-flags">
        {removed && (
          <>
            <span className="dot"> · </span>
            <strong title="No longer in the deck. + adds it again.">Removed</strong>
          </>
        )}
        {status !== 'legal' && !card.missing && !removed && (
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
