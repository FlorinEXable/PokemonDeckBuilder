import { useCallback, useEffect, useId, useState } from 'react'
import { countCards, DECK_SIZE, groupDeck } from '../../core/deck'
import { countGames } from '../../core/record'
import type { Deck } from '../../shared/decks'
import {
  GAME_RESULTS,
  MAX_GAME_NOTE,
  MAX_MATCHUP_TEXT,
  type Game,
  type GameResult,
  type Matchup,
  type MatchupText,
  type NewGame,
  type Opponent,
} from '../../shared/matchups'
import { copyMatchup, type MatchupDecks } from './boardDecks'
import { ImportDeck } from './ImportDeck'
import { formatDate, kindLabel } from './labels'
import { RecordText } from './MatchupsScreen'

interface Props {
  deck: Deck
  opponentId: number
  /** Changes when the stored cards do. */
  dataVersion: string
  onBack: () => void
  /** Puts both decks on the board, and shows it. */
  onBoard: (decks: MatchupDecks) => void
}

/** The plan, notes and games of one deck against one opposing deck. */
export function MatchupPage({ deck, opponentId, dataVersion, onBack, onBoard }: Props) {
  /** Null when the opposing deck does not exist. */
  const [matchup, setMatchup] = useState<Matchup | null>()
  const [error, setError] = useState<string>()

  const load = useCallback(
    () =>
      window.api
        .getMatchup(deck.id, opponentId)
        .then(setMatchup, (reason: unknown) => setError(String(reason))),
    [deck.id, opponentId],
  )
  useEffect(() => void load(), [load, dataVersion])

  async function change(action: () => Promise<void>): Promise<void> {
    await action()
    setError(undefined)
    await load()
  }

  /** Returns whether it succeeded. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    try {
      await change(action)
      return true
    } catch (reason) {
      setError(String(reason))
      return false
    }
  }

  return (
    <>
      <button type="button" onClick={onBack}>
        ← All matchups
      </button>
      {error && <p role="alert">{error}</p>}
      {matchup === null && <p>This opposing deck no longer exists.</p>}
      {matchup && (
        <>
          <h2>
            {deck.name} against {matchup.opponent.name}
          </h2>
          {deck.cards.length > 0 && matchup.opponent.cards.length > 0 ? (
            <button
              type="button"
              title="Chooses both decks on the Board. Pokémon that are there stay."
              onClick={() => onBoard(copyMatchup(deck, matchup.opponent))}
            >
              Put both decks on the board
            </button>
          ) : (
            <p className="hint">
              Once both decks have cards, you can put them on the board from here.
            </p>
          )}
          <div className="matchup-columns">
            <div>
              <PlanAndNotes
                start={{ plan: matchup.plan, notes: matchup.notes }}
                onSave={(text) => window.api.saveMatchupText(deck.id, opponentId, text)}
              />
              <CardList
                opponent={matchup.opponent}
                onSave={(cards) => change(() => window.api.setOpponentCards(opponentId, cards))}
                onRemove={() => run(() => window.api.setOpponentCards(opponentId, []))}
              />
            </div>
            <Games
              games={matchup.games}
              onAdd={(game) => run(() => window.api.addGame(deck.id, opponentId, game))}
              onUpdate={(id, game) => run(() => window.api.updateGame(id, game))}
              onDelete={(id) => run(() => window.api.deleteGame(id))}
            />
          </div>
        </>
      )}
    </>
  )
}

interface TextProps {
  /** Only read at first, because the text changes nowhere else. */
  start: MatchupText
  onSave: (text: MatchupText) => Promise<void>
}

/** Saved with every key, so closing the app loses nothing. */
function PlanAndNotes({ start, onSave }: TextProps) {
  const id = useId()
  const [text, setText] = useState(start)
  const [error, setError] = useState<string>()
  const change = (changes: Partial<MatchupText>) => {
    const next = { ...text, ...changes }
    setText(next)
    onSave(next).then(
      () => setError(undefined),
      (reason: unknown) => setError(String(reason)),
    )
  }
  const field = (name: keyof MatchupText, label: string, hint: string, rows: number) => (
    <div className="matchup-text">
      <label htmlFor={`${id}-${name}`}>
        <strong>{label}</strong>
      </label>
      <textarea
        id={`${id}-${name}`}
        rows={rows}
        placeholder={hint}
        maxLength={MAX_MATCHUP_TEXT}
        value={text[name]}
        onChange={(event) => change({ [name]: event.target.value })}
      />
    </div>
  )
  return (
    <section aria-label="Plan and notes">
      {error && <p role="alert">Your last change is not saved. {error}</p>}
      {field(
        'plan',
        'Plan',
        'How you want to win, what to search for first, which Prizes to take',
        7,
      )}
      {field('notes', 'Notes', 'What you learned while playing', 7)}
      <p className="hint">Saved while you type.</p>
    </section>
  )
}

interface CardListProps {
  opponent: Opponent
  /** Fails when the list could not be saved, to show the error beside the preview. */
  onSave: (cards: { id: string; count: number }[]) => Promise<void>
  /** Returns whether it succeeded. */
  onRemove: () => Promise<boolean>
}

function CardList({ opponent: { cards }, onSave, onRemove }: CardListProps) {
  const [asking, setAsking] = useState<'import' | 'remove'>()
  const total = countCards(cards)
  if (asking === 'import') {
    return (
      <ImportDeck
        title="Card list of the opposing deck"
        save={{ button: cards.length ? 'Replace card list' : 'Save card list' }}
        onSave={async (_name, next) => {
          await onSave(next)
          setAsking(undefined)
        }}
        onCancel={() => setAsking(undefined)}
      />
    )
  }
  return (
    <section aria-label="Card list">
      <h3>Card list</h3>
      {total === 0 ? (
        <p>
          Optional. With a list, the Board and the Damage screen offer the cards of this deck. All
          your decks share it.
        </p>
      ) : (
        <details>
          <summary>
            {total} of {DECK_SIZE} cards
          </summary>
          {groupDeck(cards).map(({ kind, count, cards }) => (
            <div key={kind}>
              <h4>
                {kind === null ? 'Not in the card data' : kindLabel(kind)} ({count})
              </h4>
              <ul>
                {cards.map((card) => (
                  <li key={card.id}>
                    {card.count} × {card.name}, {card.setName} {card.number}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
      {asking === 'remove' ? (
        <div className="row">
          <span>Remove the card list for good?</span>
          <button
            type="button"
            // It appears below the button that asks, where a double click would confirm at once.
            onClick={(event) => {
              if (event.detail > 1) return
              void onRemove().then((removed) => removed && setAsking(undefined))
            }}
          >
            Yes, remove
          </button>
          <button type="button" autoFocus onClick={() => setAsking(undefined)}>
            Keep
          </button>
        </div>
      ) : (
        <div className="row">
          <button type="button" onClick={() => setAsking('import')}>
            {total ? 'Paste another list' : 'Paste a list'}
          </button>
          {total > 0 && (
            <button type="button" onClick={() => setAsking('remove')}>
              Remove list
            </button>
          )}
        </div>
      )}
    </section>
  )
}

const RESULT_LABELS: Record<GameResult, string> = { win: 'Win', loss: 'Loss', tie: 'Tie' }

interface GamesProps {
  games: Game[]
  /** These return whether they succeeded. */
  onAdd: (game: NewGame) => Promise<boolean>
  onUpdate: (id: number, game: NewGame) => Promise<boolean>
  onDelete: (id: number) => Promise<boolean>
}

type Details = Omit<NewGame, 'result'>
type EnteredDetails = Omit<Details, 'playedOn'> & { playedOn: string | null }

const NO_DETAILS: EnteredDetails = { playedOn: null, wentFirst: null, note: '' }

function Games({ games, onAdd, onUpdate, onDelete }: GamesProps) {
  /** Without a date, the game was played today, also when the app stays open overnight. */
  const [entered, setEntered] = useState<EnteredDetails>(NO_DETAILS)
  const details = { ...entered, playedOn: entered.playedOn ?? today() }
  const [saving, setSaving] = useState(false)
  /** The game that is being changed or whose deletion must be confirmed. */
  const [asking, setAsking] = useState<{ id: number; about: 'change' | 'delete' }>()
  const first = games.filter(({ wentFirst }) => wentFirst === true)
  const second = games.filter(({ wentFirst }) => wentFirst === false)

  async function add(result: GameResult) {
    setSaving(true)
    // Read again, because the screen can be older than today.
    if (await onAdd({ ...entered, playedOn: entered.playedOn ?? today(), result })) {
      // An entered date stays, to enter several games of the same day.
      setEntered(({ playedOn }) => ({ ...NO_DETAILS, playedOn }))
    }
    setSaving(false)
  }

  return (
    <section aria-label="Record">
      <h3>Record</h3>
      <p data-testid="record">
        <RecordText record={countGames(games)} />
      </p>
      {first.length + second.length > 0 && (
        <dl>
          <dt>Going first</dt>
          <dd data-testid="record-first">
            <RecordText record={countGames(first)} />
          </dd>
          <dt>Going second</dt>
          <dd data-testid="record-second">
            <RecordText record={countGames(second)} />
          </dd>
        </dl>
      )}
      <fieldset className="game-fields">
        <legend>Record a game</legend>
        <GameDetails
          details={details}
          onChange={(changes) =>
            setEntered((last) => {
              const next = { ...last, ...changes }
              return next.playedOn === today() ? { ...next, playedOn: null } : next
            })
          }
        />
        <div className="row">
          {GAME_RESULTS.map((result) => (
            <button
              key={result}
              type="button"
              disabled={saving || !isPlayable(details.playedOn)}
              // The second click of a double click would record the game twice.
              onClick={(event) => event.detail <= 1 && void add(result)}
            >
              {RESULT_LABELS[result]}
            </button>
          ))}
        </div>
      </fieldset>
      <ul className="games" aria-label="Games">
        {games.map((game) => {
          const about = asking?.id === game.id ? asking.about : undefined
          if (about === 'change') {
            return (
              <li key={game.id}>
                <ChangeGame
                  game={game}
                  onSave={async (next) => {
                    if (await onUpdate(game.id, next)) setAsking(undefined)
                  }}
                  onCancel={() => setAsking(undefined)}
                />
              </li>
            )
          }
          return (
            <li key={game.id}>
              <div className="deck-name">
                <strong>{RESULT_LABELS[game.result]}</strong>
                <span>
                  {formatDate(game.playedOn)}
                  {game.wentFirst !== null && ` · went ${game.wentFirst ? 'first' : 'second'}`}
                </span>
                {game.note && <span>{game.note}</span>}
              </div>
              {about === 'delete' ? (
                <div className="row">
                  <span>Delete for good?</span>
                  <button
                    type="button"
                    onClick={() =>
                      void onDelete(game.id).then((deleted) => deleted && setAsking(undefined))
                    }
                  >
                    Yes, delete
                  </button>
                  <button type="button" autoFocus onClick={() => setAsking(undefined)}>
                    Keep
                  </button>
                </div>
              ) : (
                <div className="row">
                  <button type="button" onClick={() => setAsking({ id: game.id, about: 'change' })}>
                    Change
                  </button>
                  <button type="button" onClick={() => setAsking({ id: game.id, about: 'delete' })}>
                    Delete
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface ChangeGameProps {
  game: Game
  onSave: (game: NewGame) => Promise<void>
  onCancel: () => void
}

function ChangeGame({ game, onSave, onCancel }: ChangeGameProps) {
  const [result, setResult] = useState(game.result)
  const [details, setDetails] = useState<Details>({
    playedOn: game.playedOn,
    wentFirst: game.wentFirst,
    note: game.note,
  })
  const field = useId()
  return (
    <fieldset className="game-fields">
      <legend>Change this game</legend>
      <label htmlFor={field}>Result</label>
      <select
        id={field}
        autoFocus
        value={result}
        onChange={(event) => setResult(event.target.value as GameResult)}
      >
        {GAME_RESULTS.map((value) => (
          <option key={value} value={value}>
            {RESULT_LABELS[value]}
          </option>
        ))}
      </select>
      <GameDetails
        details={details}
        onChange={(changes) => setDetails((last) => ({ ...last, ...changes }))}
      />
      <div className="row">
        <button
          type="button"
          disabled={!isPlayable(details.playedOn)}
          onClick={() => void onSave({ ...details, result })}
        >
          Save game
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </fieldset>
  )
}

interface DetailsProps {
  details: Details
  onChange: (changes: Partial<Details>) => void
}

function GameDetails({ details, onChange }: DetailsProps) {
  const field = useId()
  const { playedOn, wentFirst, note } = details
  return (
    <>
      <label htmlFor={`${field}-date`}>Date</label>
      <input
        id={`${field}-date`}
        type="date"
        max={today()}
        value={playedOn}
        onChange={(event) => onChange({ playedOn: event.target.value })}
      />
      {playedOn > today() && <p className="not-legal">This date is in the future.</p>}
      <label htmlFor={`${field}-turn`}>You went</label>
      <select
        id={`${field}-turn`}
        value={wentFirst === null ? '' : wentFirst ? 'first' : 'second'}
        onChange={({ target: { value } }) =>
          onChange({ wentFirst: value === '' ? null : value === 'first' })
        }
      >
        <option value="">Not entered</option>
        <option value="first">First</option>
        <option value="second">Second</option>
      </select>
      <label htmlFor={`${field}-note`}>Note</label>
      <input
        id={`${field}-note`}
        type="text"
        placeholder="Optional"
        maxLength={MAX_GAME_NOTE}
        value={note}
        onChange={(event) => onChange({ note: event.target.value })}
      />
    </>
  )
}

/** An empty date is one that is not complete yet. */
const isPlayable = (date: string) => date !== '' && date <= today()

/** The date on this PC's calendar, as YYYY-MM-DD. */
function today(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
