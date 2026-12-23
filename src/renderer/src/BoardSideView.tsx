import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { pokemonHp, type Cards } from '../../core/board/attacks'
import {
  attach,
  BENCH_SIZE,
  clearSide,
  findExtraCopies,
  MAX_BENCH_SIZE,
  MAX_NUMBER,
  moveToActive,
  moveToBench,
  setBenchSize,
  setCounters,
  setDeck,
  setNumber,
  type BoardCard,
  type BoardDeck,
  type BoardPokemon,
  type BoardSide,
  type SideName,
} from '../../core/board/state'
import { basicEnergyType } from '../../core/cards/normalize'
import { DAMAGE_PER_COUNTER } from '../../core/damage'
import { sameCards } from '../../core/practice'
import type { ChangeBoard } from './BoardAttacks'
import { loadBoardDeck, type DeckChoices } from './boardDecks'
import type { OpenPanel } from './BoardPanel'
import { boardEnergyDrag, boardPokemonDrag, startDrag, useDrops, type Drops } from './cardDrop'
import { CardPicture } from './CardPicture'
import { EnergyIcon } from './CardText'

interface Props {
  name: SideName
  side: BoardSide
  cards: Cards
  choices: DeckChoices
  /** The Pokémon whose details are open. */
  openKey: number | undefined
  onOpen: (panel: OpenPanel) => void
  onChange: ChangeBoard
}

/** The places of one player. The Active Spot is beside the Bench, so that both sides fit in a window. */
export function BoardSideView({ name, side, cards, choices, openKey, onOpen, onChange }: Props) {
  const title = name === 'you' ? 'You' : 'Opponent'
  const owner = name === 'you' ? 'Your' : 'Opponent’s'
  const { active, bench, benchSize } = side
  const extra = findExtraCopies(side)

  const pokemon = (shown: BoardPokemon, place: string) => (
    <PokemonTile
      key={shown.key}
      pokemon={shown}
      place={`${owner} ${place}`}
      hp={cards.has(shown.card.id) ? pokemonHp(cards.get(shown.card.id)!) : null}
      isOpen={openKey === shown.key}
      dragType={boardPokemonDrag(name, shown === active ? 'active' : 'bench')}
      onOpen={() => onOpen({ kind: 'pokemon', key: shown.key })}
      onChange={onChange}
    />
  )

  /** A place takes Energy for its Pokémon, and a Pokémon that can move there. */
  const energyDrop = (key: number): Drops => [
    [
      boardEnergyDrag(name),
      (card) => onChange((last) => attach(last, key, 'energy', JSON.parse(card) as BoardCard)),
    ],
  ]
  const activeDrops: Drops = [
    ...(active ? energyDrop(active.key) : []),
    [boardPokemonDrag(name, 'bench'), (key) => onChange((last) => moveToActive(last, Number(key)))],
  ]
  const benchDrops = (benched: BoardPokemon | undefined): Drops =>
    benched
      ? [
          ...energyDrop(benched.key),
          [
            boardPokemonDrag(name, 'active'),
            () => onChange((last) => moveToActive(last, benched.key)),
          ],
        ]
      : [
          [
            boardPokemonDrag(name, 'active'),
            (key) => onChange((last) => moveToBench(last, Number(key))),
          ],
        ]

  const emptyPlace = (place: 'active' | 'bench') => (
    <button
      type="button"
      className="board-empty"
      aria-label={
        place === 'active' ? `Choose ${owner} Active Pokémon` : `Add a Pokémon to ${owner} Bench`
      }
      onClick={() => onOpen({ kind: 'place', side: name, place })}
    >
      + {place === 'active' ? 'Active' : 'Bench'}
    </button>
  )

  const number = (key: 'prizes' | 'hand', label: string) => (
    <label>
      {label}{' '}
      <input
        type="number"
        min={0}
        max={MAX_NUMBER}
        value={side[key]}
        onChange={(event) =>
          onChange(
            (last) => setNumber(last, name, key, event.target.valueAsNumber),
            `${name} ${key}`,
          )
        }
      />
    </label>
  )

  const parts = [
    <div key="facts" className="board-facts">
      <DeckChoice name={name} deck={side.deck} choices={choices} onChange={onChange} />
      {number('prizes', 'Prizes')}
      {number('hand', 'Hand')}
      <label>
        Bench{' '}
        <select
          aria-label="Bench size"
          value={benchSize}
          onChange={(event) =>
            onChange((last) => setBenchSize(last, name, Number(event.target.value)))
          }
        >
          {Array.from({ length: MAX_BENCH_SIZE - BENCH_SIZE + 1 }, (_, index) => (
            <option key={index} disabled={BENCH_SIZE + index < bench.length}>
              {BENCH_SIZE + index}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        title="Energy to drag onto the Pokémon of this side"
        onClick={() => onOpen({ kind: 'energy', side: name })}
      >
        Energy
      </button>
      {(['discard', 'played'] as const).map((pile) => (
        <button
          key={pile}
          type="button"
          title={
            pile === 'discard' ? 'Discard pile' : 'Trainers played this turn, except the Stadium'
          }
          onClick={() => onOpen({ kind: 'pile', side: name, pile })}
        >
          {pile === 'discard' ? 'Discard' : 'Played'} ({side[pile].length})
        </button>
      ))}
      <button
        type="button"
        title="Removes everything from this side, but not its deck"
        onClick={() => onChange((last) => clearSide(last, name))}
      >
        Clear
      </button>
      {extra.length > 0 && (
        <p className="hint not-yet-legal" data-testid={`${name}-extra`}>
          More copies than the deck has:{' '}
          {extra
            .map(({ card, used, inDeck }) => `${card.name} (${used} used, ${inDeck} in the deck)`)
            .join(', ')}
          .
        </p>
      )}
    </div>,
    <div key="places" className="board-places">
      <Place as="div" className="board-active" drops={activeDrops}>
        <span>Active</span>
        {active ? pokemon(active, 'Active Pokémon') : emptyPlace('active')}
      </Place>
      <ul className="board-bench" aria-label={`${owner} Bench`}>
        {Array.from({ length: benchSize }, (_, index) => {
          const benched = bench[index]
          return (
            <Place
              as="li"
              key={benched ? benched.key : `empty ${index}`}
              drops={benchDrops(benched)}
            >
              {benched ? pokemon(benched, `Bench ${index + 1}`) : emptyPlace('bench')}
            </Place>
          )
        })}
      </ul>
    </div>,
  ]
  // The Pokémon of both players are nearest to the middle of the board.
  return (
    <section className="board-side" aria-label={title}>
      {name === 'you' ? parts.reverse() : parts}
    </section>
  )
}

interface PlaceProps {
  as: 'div' | 'li'
  className?: string
  drops: Drops
  children: ReactNode
}

/** A place for a Pokémon, where something can be dropped. */
function Place({ as: Element, className = '', drops, children }: PlaceProps) {
  const { dropping, handlers } = useDrops(drops)
  return (
    <Element className={dropping ? `${className} dropping` : className || undefined} {...handlers}>
      {children}
    </Element>
  )
}

interface TileProps {
  pokemon: BoardPokemon
  /** Such as "Your Bench 1". */
  place: string
  /** As printed. */
  hp: number | null
  isOpen: boolean
  dragType: ReturnType<typeof boardPokemonDrag>
  onOpen: () => void
  onChange: ChangeBoard
}

function PokemonTile(props: TileProps) {
  const { pokemon, place, hp, isOpen, dragType, onOpen, onChange } = props
  const { key, card, energy, tools, counters, conditions } = pokemon
  const damage = counters * DAMAGE_PER_COUNTER
  const setDamage = (change: number) =>
    onChange((board) => setCounters(board, key, counters + change))
  return (
    <article
      className="board-pokemon"
      aria-label={place}
      data-open={isOpen || undefined}
      draggable
      onDragStart={(event) => startDrag(event, dragType, String(key))}
    >
      <button
        type="button"
        className="open-card"
        title={`${card.name}: Energy, Tools, conditions and more. Drag a Benched Pokémon and the Active one onto each other to swap them.`}
        data-pokemon={key}
        aria-expanded={isOpen}
        onClick={onOpen}
      >
        <CardPicture key={card.id} card={card} />
        <strong>{card.name}</strong>
      </button>
      <div className="board-attached" data-testid="attached">
        {energy.map(({ name }, index) => {
          const type = basicEnergyType(name)
          return type ? (
            <EnergyIcon key={index} type={type} />
          ) : (
            <span key={index} className="board-chip" title={name}>
              {name}
            </span>
          )
        })}
        {tools.map(({ name }, index) => (
          <span key={`tool ${index}`} className="board-chip" title={`Tool: ${name}`}>
            {name}
          </span>
        ))}
        {conditions.map((condition) => (
          <span key={condition} className="board-chip condition">
            {condition}
          </span>
        ))}
      </div>
      <div className="board-damage">
        <button
          type="button"
          aria-label={`10 less damage on ${card.name}, ${place}`}
          aria-disabled={counters === 0}
          onClick={() => setDamage(-1)}
        >
          −
        </button>
        <span title="Damage on it, and its printed HP">
          <strong data-testid="taken" className={damage ? 'not-legal' : undefined}>
            {damage}
          </strong>
          /{hp ?? '?'}
        </span>
        <button
          type="button"
          aria-label={`10 more damage on ${card.name}, ${place}`}
          onClick={() => setDamage(1)}
        >
          +
        </button>
      </div>
    </article>
  )
}

interface DeckChoiceProps {
  name: SideName
  deck: BoardDeck | null
  choices: DeckChoices
  onChange: ChangeBoard
}

/** The board keeps a copy of the list, so a deck that changed later must be loaded again. */
function DeckChoice({ name, deck, choices, onChange }: DeckChoiceProps) {
  const field = useId()
  const { decks, opponents, version } = choices
  const [error, setError] = useState<string>()
  /** The list as it is now. */
  const [now, setNow] = useState<BoardDeck | null>(null)
  /** An answer for an earlier choice is out of date. */
  const lastChoice = useRef(0)
  const value = deck ? `${deck.source} ${deck.id}` : ''
  const { source, id } = deck ?? {}

  useEffect(() => {
    if (source === undefined || id === undefined || version === 0) return
    let current = true
    loadBoardDeck(source, id, opponents).then(
      (list) => {
        if (!current) return
        setNow(list)
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [source, id, opponents, version])

  async function choose(next: string) {
    const choice = ++lastChoice.current
    setError(undefined)
    if (!next) return onChange((board) => setDeck(board, name, null))
    const [source, id] = next.split(' ') as [BoardDeck['source'], string]
    try {
      const list = await loadBoardDeck(source, Number(id), opponents)
      if (choice !== lastChoice.current) return
      if (list) onChange((board) => setDeck(board, name, list))
      else setError('This deck no longer exists.')
    } catch (reason) {
      if (choice === lastChoice.current) setError(String(reason))
    }
  }

  const all = [
    { label: 'Your decks', source: 'deck', items: decks },
    { label: 'Opposing decks', source: 'opponent', items: opponents },
  ]
  const isListed = all.some(({ source, items }) =>
    items.some((item) => `${source} ${item.id}` === value),
  )
  const changed =
    deck && now && now.source === source && now.id === id && !sameCards(deck.cards, now.cards)
  return (
    <>
      <span className="board-deck">
        <label htmlFor={field}>{name === 'you' ? 'You' : 'Opponent'}</label>
        <select id={field} value={value} onChange={(event) => void choose(event.target.value)}>
          <option value="">No deck</option>
          {deck && !isListed && <option value={value}>{deck.name}</option>}
          {all.map(
            ({ label, source, items }) =>
              items.length > 0 && (
                <optgroup key={source} label={label}>
                  {items.map((item) => (
                    <option key={item.id} value={`${source} ${item.id}`}>
                      {item.name}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </span>
      {changed && (
        <button
          type="button"
          title="The deck has changed since it was chosen for the board"
          onClick={() => onChange((board) => setDeck(board, name, now))}
        >
          Use the changed list
        </button>
      )}
      {error && <span role="alert">{error}</span>}
    </>
  )
}
