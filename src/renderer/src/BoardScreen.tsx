import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from 'react'
import { findAttacks } from '../../core/board/attacks'
import { changeBoard, NEW_HISTORY, undoBoard } from '../../core/board/history'
import {
  addPokemon,
  cardsInPlay,
  findPokemon,
  NEW_BOARD,
  setStadium,
  setTurn,
  SIDES,
  type BoardCard,
  type SideName,
} from '../../core/board/state'
import { MAX_CARDS_AT_ONCE } from '../../shared/api'
import type { Card } from '../../shared/cards'
import { BoardAttacks, type ChangeBoard } from './BoardAttacks'
import { BoardPanel, type OpenPanel } from './BoardPanel'
import { BoardSideView } from './BoardSideView'
import { useDeckChoices } from './boardDecks'
import { CardPicture } from './CardPicture'

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** Changes when the stored cards do. */
  dataVersion: string
}

/** Two decks on a board, with the damage of every attack. Nothing is saved. */
export function BoardScreen({ active, dataVersion }: Props) {
  const [history, setHistory] = useState(NEW_HISTORY)
  const { board } = history
  const change: ChangeBoard = (next, field) =>
    setHistory((last) => changeBoard(last, next, field ?? null))
  const choices = useDeckChoices(active, dataVersion)

  const inPlay = cardsInPlay(board).map(({ id }) => id)
  const inDecks = SIDES.flatMap((side) => board.sides[side].deck?.cards.map(({ id }) => id) ?? [])
  const { cards, ready, error, retry } = useCards([...inPlay, ...inDecks], inPlay, dataVersion)
  /** The last board whose cards are all loaded, so that a new card does not empty the results. */
  const [counted, setCounted] = useState(board)
  if (ready && counted !== board) setCounted(board)

  const [chosen, setChosen] = useState<OpenPanel>()
  // Undo can take away the Pokémon that is open.
  const open = chosen?.kind === 'pokemon' && !findPokemon(board, chosen.key) ? undefined : chosen
  /** What opened the panel, to return the keyboard focus there. */
  const opener = useRef<Element>(null)
  const table = useRef<HTMLDivElement>(null)
  const column = useRef<HTMLDivElement>(null)
  /** Whether the panel was closed here, so the focus must return to the board. */
  const returnTo = useRef<string>(undefined)

  function show(next: OpenPanel) {
    if (!column.current?.contains(document.activeElement)) opener.current = document.activeElement
    setChosen(next)
  }
  function close() {
    returnTo.current = open?.kind === 'pokemon' ? `[data-pokemon="${open.key}"]` : ''
    setChosen(undefined)
  }
  useLayoutEffect(() => {
    if (open) {
      column.current!.scrollTop = 0
      return
    }
    if (returnTo.current === undefined) return
    const pokemon = returnTo.current && table.current!.querySelector(returnTo.current)
    const place = opener.current?.isConnected ? opener.current : pokemon || table.current
    if (place instanceof HTMLElement) place.focus({ preventScroll: true })
    returnTo.current = undefined
  }, [open])

  function place(side: SideName, spot: 'active' | 'bench', card: BoardCard) {
    // The next card is often one for this Pokémon, such as its Energy.
    show({ kind: 'pokemon', key: board.nextKey })
    change((last) => addPokemon(last, side, spot, card))
  }

  const undo = () => setHistory(undoBoard)
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!active || event.key.toLowerCase() !== 'z' || !event.ctrlKey) return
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
    if (event.key === 'Escape' && open) close()
  }

  /** The control that got the first click. */
  const clicked = useRef<Element | null>(null)
  /** The second click of a double click must not reach what moved under the pointer. */
  function onClickCapture(event: MouseEvent) {
    const control = (event.target as Element).closest('button, summary, label, input, select')
    if (event.detail <= 1) clicked.current = control
    else if (control !== clicked.current) {
      event.stopPropagation()
      event.preventDefault()
    }
  }

  const sideView = (side: SideName) => (
    <BoardSideView
      name={side}
      side={board.sides[side]}
      cards={cards}
      choices={choices}
      open={open}
      onOpen={show}
      onChange={change}
    />
  )

  return (
    <div className="board-screen" onClickCapture={onClickCapture} onKeyDown={onEscape}>
      <div ref={table} className="board" role="region" aria-label="Board" tabIndex={-1}>
        <div className="row board-bar">
          {/* Not `disabled`, which would drop the keyboard focus. */}
          <button
            type="button"
            title="Ctrl+Z"
            aria-disabled={history.past.length === 0}
            onClick={undo}
          >
            Undo
          </button>
          <button
            type="button"
            title="Removes everything from the board. Undo brings it back."
            aria-disabled={board === NEW_BOARD}
            onClick={() => {
              setChosen(undefined)
              change(() => NEW_BOARD)
            }}
          >
            New board
          </button>
          <div className="row" role="group" aria-label="Turn">
            <span>Turn:</span>
            {(['you', 'opponent'] as const).map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={board.turn === side}
                onClick={() => change((last) => setTurn(last, side))}
              >
                {side === 'you' ? 'You' : 'Opponent'}
              </button>
            ))}
          </div>
          {choices.error && <span role="alert">The decks could not be read. {choices.error}</span>}
        </div>
        {sideView('opponent')}
        <div className="row board-stadium" role="group" aria-label="Stadium">
          {board.stadium && <CardPicture key={board.stadium.id} card={board.stadium} />}
          <span>
            Stadium: <strong>{board.stadium?.name ?? 'none'}</strong>
          </span>
          <button type="button" onClick={() => show({ kind: 'stadium' })}>
            {board.stadium ? 'Change' : 'Choose'}
          </button>
          {board.stadium && (
            <button type="button" onClick={() => change((last) => setStadium(last, null))}>
              Remove
            </button>
          )}
        </div>
        {sideView('you')}
      </div>
      <div ref={column} className="board-column">
        {open && (
          <BoardPanel
            open={open}
            board={board}
            cards={cards}
            dataVersion={dataVersion}
            onOpen={show}
            onPlace={place}
            onChange={change}
            onClose={close}
          />
        )}
        {error ? (
          <div>
            <p role="alert">The cards on the board could not be read. {error}</p>
            <button type="button" onClick={retry}>
              Try again
            </button>
          </div>
        ) : (
          (['you', 'opponent'] as const).map((side) => (
            <BoardAttacks
              key={side}
              side={side}
              board={counted}
              result={findAttacks(counted, side, cards)}
              onChange={change}
            />
          ))
        )}
      </div>
    </div>
  )
}

const NO_CARDS: ReadonlyMap<string, Card> = new Map()

/**
 * What is stored about cards. `ready` is true when it is known for all of `needed`, also for those that
 * are not stored.
 */
function useCards(ids: readonly string[], needed: readonly string[], dataVersion: string) {
  const [loaded, setLoaded] = useState({
    version: dataVersion,
    cards: NO_CARDS,
    asked: new Set<string>() as ReadonlySet<string>,
  })
  const [error, setError] = useState<string>()
  const [attempt, setAttempt] = useState(0)
  const isAsked = (id: string) => loaded.version === dataVersion && loaded.asked.has(id)
  // Cards in play come first. The rest follows in the next request.
  const missing = [...new Set(ids)].filter((id) => !isAsked(id)).slice(0, MAX_CARDS_AT_ONCE)
  const wanted = JSON.stringify(missing)

  useEffect(() => {
    const ids = JSON.parse(wanted) as string[]
    if (!ids.length) return
    let current = true
    window.api.getCards(ids).then(
      (found) => {
        if (!current) return
        setError(undefined)
        setLoaded((last) => {
          const same = last.version === dataVersion
          return {
            version: dataVersion,
            cards: new Map([
              ...(same ? last.cards : []),
              ...found.map((card) => [card.id, card] as const),
            ]),
            asked: new Set([...(same ? last.asked : []), ...ids]),
          }
        })
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [wanted, dataVersion, attempt])

  return {
    cards: loaded.cards,
    ready: needed.every(isAsked),
    error: missing.length ? error : undefined,
    retry: () => setAttempt((last) => last + 1),
  }
}
