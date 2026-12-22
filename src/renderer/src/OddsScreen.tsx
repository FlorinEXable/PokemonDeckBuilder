import { useId, useState } from 'react'
import {
  chanceByTurn,
  chanceInCards,
  formatChance,
  getDeckOdds,
  HAND_SIZE,
  prizeChances,
  type NameCount,
} from '../../core/odds'
import type { Deck, DeckCard } from '../../shared/decks'
import { BarTable } from './BarTable'
import { DeckCharts } from './DeckCharts'
import { kindLabel } from './labels'

const TURNS = 10

interface Props {
  /** The open deck, if there is one. */
  deck: Deck | null
  error: string | undefined
  onChooseDeck: () => void
}

/** The odds and charts of the open deck. */
export function OddsScreen({ deck, error, onChooseDeck }: Props) {
  return (
    <div className="odds">
      {error && <p role="alert">{error}</p>}
      {deck ? (
        <>
          <h2>{deck.name}</h2>
          {deck.cards.length > 0 ? (
            <div className="odds-columns">
              <div>
                <Odds cards={deck.cards} />
              </div>
              <div>
                <DeckCharts cards={deck.cards} />
              </div>
            </div>
          ) : (
            <p>This deck is empty. Add cards to see its odds and charts.</p>
          )}
        </>
      ) : (
        <>
          <p>Open a deck to see its odds and charts.</p>
          <button type="button" onClick={onChooseDeck}>
            Choose a deck
          </button>
        </>
      )}
    </div>
  )
}

function Odds({ cards }: { cards: DeckCard[] }) {
  /** Stays chosen while the deck changes, and in other decks that have the card. */
  const [chosen, setChosen] = useState<string>()
  const field = useId()
  const odds = getDeckOdds(cards)
  if (!odds.known) {
    return (
      <section aria-label="Odds">
        <h2>Odds</h2>
        <p>There are no odds for this deck yet, because they would be wrong:</p>
        <ul className="not-legal">
          {odds.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      </section>
    )
  }

  const { basics, starters, mulligan, names } = odds
  const card = names.find(({ key }) => key === chosen) ?? names[0]!
  return (
    <section aria-label="Odds">
      <h2>Odds</h2>
      <p className="notice">
        These odds cover plain draws only: the opening hand and one card each turn. What search and
        draw cards find is not counted, so a real deck finds its cards more often.
      </p>
      <dl className="stat">
        <dt>Mulligan chance</dt>
        <dd data-testid="mulligan">{formatChance(mulligan)}</dd>
      </dl>
      <p className="hint">
        The chance that a hand of {HAND_SIZE} has none of the {basics} Basic Pokémon in the deck
        {starters > basics &&
          `, nor any of the ${starters - basics} Pokémon with an Ability to start in the Active Spot`}
        . Fossil Items do not count.
      </p>
      {starters > basics && (
        <p className="hint" data-testid="other-starters">
          All odds here assume that you keep a hand that can only start with such an Ability,
          although you may take a mulligan.
        </p>
      )}
      <p className="row">
        <label htmlFor={field}>Card</label>
        <select id={field} value={card.key} onChange={(event) => setChosen(event.target.value)}>
          {[...new Set(names.map(({ kind }) => kind))].map((kind) => (
            <optgroup key={kind} label={kindLabel(kind)}>
              {names
                .filter((name) => name.kind === kind)
                .map(({ key, name, copies }) => (
                  <option key={key} value={key}>
                    {name} ({copies})
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </p>
      <CardOdds card={card} starters={starters} />
    </section>
  )
}

function CardOdds({ card, starters }: { card: NameCount; starters: number }) {
  const row = (name: string, chance: number) => ({
    key: name,
    name,
    cells: [{ share: chance, text: formatChance(chance) }],
  })
  const prized = prizeChances(card, starters)
  return (
    <>
      <BarTable
        caption="At least one copy drawn by your turn"
        headings={['Your turn', 'Chance']}
        rows={Array.from({ length: TURNS + 1 }, (_, turn) =>
          row(turn === 0 ? 'Opening hand' : `Turn ${turn}`, chanceByTurn(card, starters, turn)),
        )}
      />
      <p className="hint">
        The same going first or second, because both players draw at the start of each of their
        turns, also the first. Cards you may draw for the opponent’s mulligans and Prizes you take
        are not counted.
      </p>
      <p className="hint">
        In any {HAND_SIZE} random cards the chance is{' '}
        <span data-testid="any-hand">{formatChance(chanceInCards(card.copies, HAND_SIZE))}</span>.
        The opening hand can differ, because a hand without a Pokémon that can start is drawn again.
      </p>
      <BarTable
        caption="Copies in your Prizes"
        headings={['Copies', 'Chance']}
        rows={[
          row('At least 1', 1 - prized[0]!),
          ...prized.map((chance, copies) =>
            row(copies === 0 ? 'None' : `Exactly ${copies}`, chance),
          ),
        ]}
      />
    </>
  )
}
