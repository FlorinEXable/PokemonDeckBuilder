import { useCallback, useEffect, useState } from 'react'
import type { BoardSummary, SavedBoard } from '../../shared/boards'
import { Panel } from './BoardPanel'
import { NameForm } from './NameForm'

interface Props {
  /** The saved board that is open. The list is read again when it changes. */
  openBoard: SavedBoard | null
  /** Whether opening another board would lose changes. */
  unsaved: boolean
  onOpen: (board: SavedBoard) => void
  onRename: (id: number, name: string) => void
  onDelete: (id: number) => void
  onClose: () => void
}

/** Every saved board, with what can be done to a whole board. */
export function SavedBoards(props: Props) {
  const { openBoard, unsaved, onOpen, onRename, onDelete, onClose } = props
  const [boards, setBoards] = useState<BoardSummary[]>()
  const [error, setError] = useState<string>()
  /** The board that a question or the name field is about. */
  const [asking, setAsking] = useState<{ id: number; about: 'open' | 'name' | 'delete' }>()

  const load = useCallback(
    () => window.api.listBoards().then(setBoards, (reason: unknown) => setError(String(reason))),
    [],
  )
  useEffect(() => void load(), [load, openBoard])

  /** Returns whether it succeeded. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError(undefined)
      setAsking(undefined)
      await load()
      return true
    } catch (reason) {
      setError(String(reason))
      return false
    }
  }

  const open = (id: number) =>
    run(async () => {
      const board = await window.api.getBoard(id)
      if (!board) throw new Error('This board no longer exists.')
      onOpen(board)
    })

  const question = (text: string, button: string, onYes: () => void) => (
    // The key makes these new buttons. Otherwise, "Keep" would not get the keyboard focus.
    <div key="question" className="row">
      <span>{text}</span>
      <button type="button" onClick={onYes}>
        {button}
      </button>
      <button type="button" autoFocus onClick={() => setAsking(undefined)}>
        Keep
      </button>
    </div>
  )

  return (
    <Panel title="Saved boards" focusTitle onClose={onClose}>
      {error && <p role="alert">{error}</p>}
      {boards?.length === 0 && <p>There are no saved boards yet. Save keeps the one on screen.</p>}
      <ul
        className="board-saved"
        aria-label="Saved boards"
        // Escape answers a question before it closes the list.
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !asking) return
          event.stopPropagation()
          setAsking(undefined)
        }}
      >
        {boards?.map(({ id, name, updatedAt }) => {
          const about = asking?.id === id ? asking.about : undefined
          if (about === 'name') {
            return (
              <li key={id} aria-label={name}>
                <NameForm
                  label="New name of the board"
                  button="Save name"
                  start={name}
                  onSave={(next) =>
                    run(async () => {
                      await window.api.renameBoard(id, next)
                      onRename(id, next.trim())
                    })
                  }
                  onCancel={() => setAsking(undefined)}
                />
              </li>
            )
          }
          return (
            <li key={id} aria-label={name}>
              <div className="deck-name">
                <strong>{name}</strong>
                <span>
                  {id === openBoard?.id && 'Open now · '}
                  changed {new Date(updatedAt).toLocaleString()}
                </span>
              </div>
              {about === 'open' ? (
                question(
                  'The board on screen has changes that are not saved.',
                  'Discard them',
                  () => void open(id),
                )
              ) : about === 'delete' ? (
                question(
                  'Delete this board for good?',
                  'Yes, delete',
                  () =>
                    void run(async () => {
                      await window.api.deleteBoard(id)
                      onDelete(id)
                    }),
                )
              ) : (
                <div className="row">
                  <button
                    type="button"
                    onClick={() => (unsaved ? setAsking({ id, about: 'open' }) : void open(id))}
                  >
                    Open
                  </button>
                  <button type="button" onClick={() => void run(() => window.api.copyBoard(id))}>
                    Copy
                  </button>
                  <button type="button" onClick={() => setAsking({ id, about: 'name' })}>
                    Rename
                  </button>
                  <button type="button" onClick={() => setAsking({ id, about: 'delete' })}>
                    Delete
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
