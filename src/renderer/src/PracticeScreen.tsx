import { useState } from 'react'
import { findDeckProblems, HAND_SIZE, PRIZES } from '../../core/odds'
import {
  drawAgain,
  drawForTurn,
  keepHand,
  sameCards,
  startPractice,
  type PracticeCard,
  type PracticeGame,
} from '../../core/practice'
import type { Deck, DeckCard } from '../../shared/decks'
import { CardPicture } from './CardPicture'

interface Props {
  /** The open deck, if there is one. */
  deck: Deck | null
  error: string | undefined
  onChooseDeck: () => void
}

/** Practice draws with the open deck. Another deck ends the game. */
export function PracticeScreen({ deck, error, onChooseDeck }: Props) {
  return (
    <div className="practice">
      {error && <p role="alert">{error}</p>}
      {deck ? (
        <>
          <h2>{deck.name}</h2>
          <Practice key={deck.id} cards={deck.cards} />
        </>
      ) : (
        <>
          <p>Open a deck to draw practice hands.</p>
          <button type="button" onClick={onChooseDeck}>
            Choose a deck
          </button>
        </>
      )}
    </div>
  )
}

function Practice({ cards }: { cards: DeckCard[] }) {
  const [game, setGame] = useState<PracticeGame>()
  const [prizesShown, setPrizesShown] = useState(false)
  const problems = findDeckProblems(cards)

  function newHand() {
    setGame(startPractice(cards, Math.random))
    setPrizesShown(false)
  }

  // Not `disabled`, which would drop the keyboard focus.
  const action = (label: string, enabled: boolean, run: () => void) => (
    <button type="button" aria-disabled={!enabled} onClick={() => enabled && run()}>
      {label}
    </button>
  )

  return (
    <>
      <p className="notice">
        These are plain draws only. You cannot play cards or use search effects here, so every card
        you draw stays in your hand. The extra cards that players may draw for each other’s
        mulligans are not included.
      </p>
      {problems.length > 0 && (
        <>
          <p>You cannot draw a new hand from this deck yet:</p>
          <ul className="not-legal">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </>
      )}
      {game && !sameCards(game.deck, cards) && (
        <p className="notice" data-testid="deck-changed">
          The deck has changed. This game continues with the cards it started with. A new hand uses
          the changed deck.
        </p>
      )}
      {/* Each button keeps its place, so that a double click never reaches another action. */}
      <div className="row practice-actions">
        {action('New hand', problems.length === 0, newHand)}
        {game && (
          <>
            {action(
              `Draw for turn ${game.drawn.length + 1}`,
              game.phase === 'playing' && game.left.length > 0,
              () => setGame(drawForTurn(game)),
            )}
            {action('Keep hand', game.phase === 'choice', () => setGame(keepHand(game)))}
            {action('Take a mulligan', game.phase === 'choice', () =>
              setGame(drawAgain(game, Math.random)),
            )}
            {action('Draw again', game.phase === 'mulligan', () =>
              setGame(drawAgain(game, Math.random)),
            )}
          </>
        )}
      </div>
      {game && (
        <Table
          game={game}
          prizesShown={prizesShown}
          onTogglePrizes={() => setPrizesShown(!prizesShown)}
        />
      )}
    </>
  )
}

interface TableProps {
  game: PracticeGame
  prizesShown: boolean
  onTogglePrizes: () => void
}

function Table({ game, prizesShown, onTogglePrizes }: TableProps) {
  const { drawn, left, mulligans, openingHand, phase, prizes } = game
  const turn = drawn.length
  return (
    <>
      <dl className="practice-facts">
        <div>
          <dt>Turn</dt>
          <dd data-testid="turn">
            {turn > 0 ? turn : phase === 'playing' ? 'Before turn 1' : 'Setup'}
          </dd>
        </div>
        <div>
          <dt>Cards left in the deck</dt>
          <dd data-testid="cards-left">{left.length}</dd>
        </div>
        <div>
          <dt>Mulligans</dt>
          <dd data-testid="mulligans">{mulligans}</dd>
        </div>
      </dl>
      <p role="status">{describe(game)}</p>
      <div className="practice-table">
        <div className="practice-hand">
          {turn > 0 && (
            <section aria-label="Drawn cards">
              <h2>Drawn cards, newest first</h2>
              <ul className="tiles">
                {drawn
                  .map((copy, index) => (
                    <Tile key={copy.key} copy={copy} note={`Turn ${index + 1}`} />
                  ))
                  .reverse()}
              </ul>
            </section>
          )}
          <section aria-label="Opening hand">
            <h2>{phase === 'mulligan' ? 'Mulligan' : 'Opening hand'}</h2>
            <ul className="tiles">
              {openingHand.map((copy) => (
                <Tile key={copy.key} copy={copy} />
              ))}
            </ul>
          </section>
        </div>
        {phase === 'playing' && (
          <section className="practice-prizes" aria-label="Prizes">
            <h2>Prizes</h2>
            <p>
              <button type="button" onClick={onTogglePrizes}>
                {prizesShown ? 'Turn Prizes face down' : 'Look at Prizes'}
              </button>
            </p>
            <ul className="tiles">
              {prizes.map((copy, index) =>
                prizesShown ? (
                  <Tile key={copy.key} copy={copy} />
                ) : (
                  <li key={copy.key}>
                    <div
                      className="picture face-down"
                      role="img"
                      aria-label={`Prize ${index + 1}, face down`}
                    />
                  </li>
                ),
              )}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

function describe({ drawn, left, openingHand, phase }: PracticeGame): string {
  if (phase === 'mulligan') {
    return `Mulligan: none of these ${HAND_SIZE} cards can start in the Active Spot. Draw again.`
  }
  if (phase === 'choice') {
    const starters = openingHand.filter(({ card }) => card.canStart).map(({ card }) => card.name)
    const names = [...new Set(starters)].join(' or ')
    return `This hand has no Basic Pokémon, but ${names} can start in the Active Spot. Keep the hand or take a mulligan.`
  }
  if (left.length === 0) {
    return 'The deck is empty. A player who cannot draw at the start of their turn loses.'
  }
  const last = drawn.at(-1)
  if (last) return `You drew ${last.card.name}.`
  return `You keep this hand, and ${PRIZES} Prizes are set aside.`
}

function Tile({ copy: { card }, note }: { copy: PracticeCard; note?: string }) {
  return (
    <li>
      <CardPicture card={card} />
      <strong title={card.name}>{card.name}</strong>
      {note && <span>{note}</span>}
    </li>
  )
}
