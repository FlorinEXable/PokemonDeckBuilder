import { countCards, groupDeck } from '../../core/deck'
import { getEnergyChart, getEvolutionLines } from '../../core/deckCharts'
import type { DeckCard } from '../../shared/decks'
import { BarTable } from './BarTable'
import { EnergyIcon } from './CardText'
import { kindLabel } from './labels'

/** What a deck is made of. Also for decks that are not finished. */
export function DeckCharts({ cards }: { cards: DeckCard[] }) {
  const total = countCards(cards)
  const groups = groupDeck(cards)
  const largest = Math.max(...groups.map(({ count }) => count))
  const { types, special } = getEnergyChart(cards)
  const most = Math.max(...types.flatMap(({ energy, pokemon }) => [energy, pokemon]))
  const lines = getEvolutionLines(cards)
  const longest = Math.max(...lines.flat(2).map(({ count }) => count))
  const missing = countCards(cards.filter((card) => card.missing))

  return (
    <>
      <section aria-label="Card mix">
        <h2>Card mix</h2>
        <BarTable
          caption={`Share of the ${total} ${total === 1 ? 'card' : 'cards'} in the deck`}
          headings={['Kind', 'Cards']}
          rows={groups.map(({ kind, count }) => {
            const name = kind === null ? 'Not in the card data' : kindLabel(kind)
            const percent = Math.round((count / total) * 100)
            return {
              key: name,
              name,
              cells: [{ share: count / largest, text: `${count} (${percent}%)` }],
            }
          })}
        />
      </section>
      {missing > 0 && (
        <p className="not-yet-legal">
          The Energy and evolution charts can be incomplete, because {missing}{' '}
          {missing === 1 ? 'card is' : 'cards are'} not in the card data.
        </p>
      )}
      <section aria-label="Energy">
        <h2>Energy</h2>
        {types.length > 0 ? (
          <BarTable
            caption="Basic Energy, and the Pokémon with an attack that needs that type"
            headings={['Type', 'Basic Energy', 'Pokémon that need it']}
            rows={types.map(({ type, energy, pokemon }) => ({
              key: type,
              name: (
                <>
                  <EnergyIcon type={type} /> <span aria-hidden="true">{type}</span>
                </>
              ),
              cells: [energy, pokemon].map((count) => ({
                share: count / most,
                text: String(count),
              })),
            }))}
          />
        ) : (
          <p>No Basic Energy, and no attack that needs a certain type.</p>
        )}
        {special.length > 0 && (
          <p>
            Special Energy, not counted above:{' '}
            {special.map(({ name, count }) => `${count} ${name}`).join(', ')}.
          </p>
        )}
        <p className="hint">Colorless costs are left out, because any Energy pays for them.</p>
      </section>
      <section aria-label="Evolution lines">
        <h2>Evolution lines</h2>
        {lines.length === 0 && <p>No evolved Pokémon in this deck.</p>}
        {lines.map((steps) => (
          <BarTable
            key={steps[0]!.map(({ name }) => name).join()}
            caption={`From ${steps[0]!.map(({ name }) => name).join(' or ')}`}
            headings={['Card', 'Copies']}
            rows={steps.flatMap((step, index) =>
              step.map(({ name, count }) => ({
                key: name,
                name: (
                  <span style={{ paddingLeft: `${index}rem` }}>
                    {index > 0 && <span aria-hidden="true">→ </span>}
                    {name}
                  </span>
                ),
                cells: [
                  { share: count / longest, text: count > 0 ? String(count) : 'Not in the deck' },
                ],
              })),
            )}
          />
        ))}
      </section>
    </>
  )
}
