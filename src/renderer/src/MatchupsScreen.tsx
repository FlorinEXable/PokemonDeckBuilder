import { useCallback, useEffect, useState } from 'react'
import { formatChance } from '../../core/odds'
import { addRecords, formatRecord, totalGames, winRate } from '../../core/record'
import type { Deck } from '../../shared/decks'
import type { GameRecord, MatchupSummary } from '../../shared/matchups'
import type { MatchupDecks } from './boardDecks'
import { countLabel } from './labels'
import { MatchupPage } from './MatchupPage'
import { NameForm } from './NameForm'

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** The open deck, if there is one. */
  deck: Deck | null
  error: string | undefined
  /** Changes when the stored cards do. */
  dataVersion: string
  onChooseDeck: () => void
  onBoard: (decks: MatchupDecks) => void
}

/** The opposing decks, with the plans, notes and games of the open deck against them. */
export function MatchupsScreen(props: Props) {
  const { active, deck, error, dataVersion, onChooseDeck, onBoard } = props
  /** The opposing deck on screen. It stays when another deck is opened, to compare them. */
  const [opponentId, setOpponentId] = useState<number>()
  return (
    <div className="matchups">
      {error && <p role="alert">{error}</p>}
      {!deck ? (
        <>
          <p>Open a deck to plan its matchups and record its games.</p>
          <button type="button" onClick={onChooseDeck}>
            Choose a deck
          </button>
        </>
      ) : opponentId === undefined ? (
        <MatchupList key={deck.id} active={active} deck={deck} onOpen={setOpponentId} />
      ) : (
        <MatchupPage
          key={`${deck.id} ${opponentId}`}
          deck={deck}
          opponentId={opponentId}
          dataVersion={dataVersion}
          onBack={() => setOpponentId(undefined)}
          onBoard={onBoard}
        />
      )}
    </div>
  )
}

interface ListProps {
  active: boolean
  deck: Deck
  onOpen: (opponentId: number) => void
}

function MatchupList({ active, deck, onOpen }: ListProps) {
  const [matchups, setMatchups] = useState<MatchupSummary[]>()
  const [error, setError] = useState<string>()
  /** The opposing deck whose name is being changed or whose deletion must be confirmed. */
  const [asking, setAsking] = useState<{ id: number; about: 'name' | 'delete' }>()

  const load = useCallback(
    () =>
      window.api
        .listMatchups(deck.id)
        .then(setMatchups, (reason: unknown) => setError(String(reason))),
    [deck.id],
  )
  useEffect(() => {
    if (active) void load()
  }, [active, load])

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

  return (
    <>
      <h2>{deck.name}</h2>
      {matchups && (
        <p data-testid="total-record">
          All matchups: <RecordText record={addRecords(matchups.map(({ record }) => record))} />
        </p>
      )}
      <NameForm
        label="New opposing deck"
        button="Add opposing deck"
        onSave={(name) =>
          run(async () => {
            onOpen(await window.api.createOpponent(name))
          })
        }
      />
      <p className="hint">
        All your decks share the opposing decks. Plans, notes and games belong to {deck.name}.
      </p>
      {error && <p role="alert">{error}</p>}
      {matchups?.length === 0 && (
        <p>There are no opposing decks yet. Name one above. A card list is optional.</p>
      )}
      <ul className="decks" aria-label="Opposing decks">
        {matchups?.map((matchup) => {
          const { opponentId: id, name, cards, record, hasText } = matchup
          const about = asking?.id === id ? asking.about : undefined
          return (
            <li key={id} aria-label={name}>
              {about === 'name' ? (
                <NameForm
                  label="Name of the opposing deck"
                  button="Save name"
                  start={name}
                  onSave={(next) => run(() => window.api.renameOpponent(id, next))}
                  onCancel={() => setAsking(undefined)}
                />
              ) : (
                <>
                  <div className="deck-name">
                    <strong>{name}</strong>
                    <span>
                      <RecordText record={record} />
                    </span>
                    <span>
                      {hasText ? 'Has a plan or notes' : 'No plan or notes'} ·{' '}
                      {cards ? countLabel(cards, 'card') : 'no card list'}
                    </span>
                  </div>
                  {about === 'delete' ? (
                    // The key makes these new buttons. Otherwise, "Keep" would not get the focus.
                    <div key="question" className="row">
                      <span>{describeDeletion(matchup)}</span>
                      <button
                        type="button"
                        onClick={() => void run(() => window.api.deleteOpponent(id))}
                      >
                        Yes, delete
                      </button>
                      <button type="button" autoFocus onClick={() => setAsking(undefined)}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="row">
                      <button type="button" onClick={() => onOpen(id)}>
                        Open
                      </button>
                      <button type="button" onClick={() => setAsking({ id, about: 'name' })}>
                        Rename
                      </button>
                      <button type="button" onClick={() => setAsking({ id, about: 'delete' })}>
                        Delete
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** The games and plans of other decks go too, which this screen does not show. */
function describeDeletion({ allGames, allTexts }: MatchupSummary): string {
  const lost = [
    ...(allGames ? [countLabel(allGames, 'recorded game')] : []),
    ...(allTexts ? [`the plans and notes of ${countLabel(allTexts, 'deck')}`] : []),
  ]
  if (lost.length === 0) return 'Delete this opposing deck for good?'
  return `Delete it for all your decks, with ${lost.join(' and ')}?`
}

/** The wins, losses and ties, and the share that was won with the number of games behind it. */
export function RecordText({ record }: { record: GameRecord }) {
  const rate = winRate(record)
  if (rate === null) return <>No games yet</>
  return (
    <>
      <strong title="Wins, losses and ties">{formatRecord(record)}</strong> · won{' '}
      {formatChance(rate)} of {countLabel(totalGames(record), 'game')}
    </>
  )
}
