import { useState, type DragEvent, type ReactNode } from 'react'
import { pokemonHp, pokemonTypes, type Cards } from '../../core/board/attacks'
import {
  addToPile,
  attach,
  CONDITIONS,
  detach,
  evolvePokemon,
  findPokemon,
  MAX_COUNTERS,
  moveToActive,
  moveToBench,
  removeFromPile,
  removePokemon,
  setCounters,
  setStadium,
  SIDES,
  toggleCondition,
  type Board,
  type BoardCard,
  type BoardDeckCard,
  type SideName,
} from '../../core/board/state'
import { DAMAGE_PER_COUNTER, parseAmount } from '../../core/damage'
import type { CardFilters } from '../../shared/browse'
import { AmountField, Check } from './AmountField'
import type { ChangeBoard } from './BoardAttacks'
import { toBoardCard } from './boardDecks'
import { boardEnergyDrag, startDrag } from './cardDrop'
import { CardPicker, type CardGroup, type PickerCard } from './CardPicker'
import { EnergyIcon } from './CardText'
import { TypeModifiers } from './TypeModifiers'

/** What is open beside the board, about the position. */
export type OpenPanel =
  | { kind: 'place'; side: SideName; place: 'active' | 'bench' }
  | { kind: 'pokemon'; key: number; choose?: 'evolution' | 'energy' | 'tools' }
  | { kind: 'energy'; side: SideName }
  | { kind: 'pile'; side: SideName; pile: 'discard' | 'played' }
  | { kind: 'stadium' }

/** Also the Items that are played as a Pokémon, because only those have HP. */
const POKEMON: Partial<CardFilters> = { kinds: ['Pokemon', 'Item'], hpMin: 10 }
const ENERGY = ['Basic Energy', 'Special Energy']
const isEnergy = ({ kind }: BoardDeckCard) => ENERGY.includes(kind)
/** For dragging Energy from a list onto a Pokémon of the same side. */
const dragEnergy = (side: SideName) => (event: DragEvent, card: PickerCard) =>
  startDrag(event, boardEnergyDrag(side), JSON.stringify(toBoardCard(card)))
/** Those that stay beside the board after playing them have their own place. */
const PLAYED = ['Item', 'Supporter']

interface Props {
  open: OpenPanel
  board: Board
  cards: Cards
  dataVersion: string
  onOpen: (panel: OpenPanel) => void
  onPlace: (side: SideName, place: 'active' | 'bench', card: BoardCard) => void
  onChange: ChangeBoard
  onClose: () => void
}

export function BoardPanel(props: Props) {
  const { open, board, cards, dataVersion, onPlace, onChange, onClose } = props
  const owner = (side: SideName) => (side === 'you' ? 'your' : 'the opponent’s')

  /** The cards of the deck of each side that fit. */
  const groups = (
    sides: readonly SideName[],
    fits: (card: BoardDeckCard) => boolean,
  ): CardGroup[] =>
    sides.flatMap((side) => {
      const { deck } = board.sides[side]
      const fitting = deck?.cards.filter(fits) ?? []
      return deck && fitting.length ? [{ deck: deck.name, cards: fitting }] : []
    })
  const isPokemon = ({ id, kind }: BoardDeckCard) => {
    const card = cards.get(id)
    return kind === 'Pokemon' || (!!card && pokemonHp(card) !== null)
  }

  if (open.kind === 'place') {
    const { side, place } = open
    return (
      <Panel
        // Another place starts with an empty search.
        key={`${side} ${place}`}
        title={
          place === 'active'
            ? `Choose ${owner(side)} Active Pokémon`
            : `Add to ${owner(side)} Bench`
        }
        onClose={onClose}
      >
        <CardPicker
          label="Find a Pokémon"
          thing="Pokémon"
          filters={POKEMON}
          groups={groups([side], isPokemon)}
          dataVersion={dataVersion}
          focus
          onChoose={(card) => onPlace(side, place, toBoardCard(card))}
        />
      </Panel>
    )
  }
  if (open.kind === 'stadium') {
    return (
      <Panel key="stadium" title="Choose the Stadium" onClose={onClose}>
        <CardPicker
          label="Find a Stadium"
          thing="Stadium"
          filters={{ kinds: ['Stadium'] }}
          groups={groups([...SIDES].reverse(), ({ kind }) => kind === 'Stadium')}
          dataVersion={dataVersion}
          focus
          onChoose={(card) => {
            onChange((last) => setStadium(last, toBoardCard(card)))
            onClose()
          }}
        />
      </Panel>
    )
  }
  if (open.kind === 'energy') {
    const { side } = open
    const { active } = board.sides[side]
    return (
      <Panel key={`${side} energy`} title={`Energy for ${owner(side)} Pokémon`} onClose={onClose}>
        <p className="hint">
          Drag Energy onto a Pokémon.
          {active
            ? ` A click attaches it to the Active ${active.card.name}.`
            : ' A click attaches it to the Active Pokémon, once there is one.'}
        </p>
        <CardPicker
          label="Find an Energy card"
          thing="Energy card"
          filters={{ kinds: ENERGY }}
          groups={groups([side], isEnergy)}
          dataVersion={dataVersion}
          focus
          onChoose={(card) =>
            active && onChange((last) => attach(last, active.key, 'energy', toBoardCard(card)))
          }
          onDrag={dragEnergy(side)}
        />
      </Panel>
    )
  }
  if (open.kind === 'pile') {
    const { side, pile } = open
    const kinds = pile === 'played' ? PLAYED : []
    return (
      <Panel
        key={`${side} ${pile}`}
        title={
          pile === 'discard'
            ? `${side === 'you' ? 'Your' : 'The opponent’s'} discard pile`
            : `Trainers played by ${side === 'you' ? 'you' : 'the opponent'} this turn`
        }
        onClose={onClose}
      >
        <CardPicker
          label="Add a card"
          thing={pile === 'played' ? 'Trainer' : 'card'}
          filters={{ kinds }}
          groups={groups([side], ({ kind }) => !kinds.length || kinds.includes(kind))}
          dataVersion={dataVersion}
          focus
          onChoose={(card) => onChange((last) => addToPile(last, side, pile, toBoardCard(card)))}
        />
        <Copies
          cards={board.sides[side][pile]}
          onAdd={(card) => onChange((last) => addToPile(last, side, pile, card))}
          onRemove={(id) => onChange((last) => removeFromPile(last, side, pile, id))}
        />
      </Panel>
    )
  }
  return (
    <PokemonPanel key={open.key} {...props} open={open} groups={groups} isPokemon={isPokemon} />
  )
}

interface PokemonPanelProps extends Props {
  open: Extract<OpenPanel, { kind: 'pokemon' }>
  groups: (sides: readonly SideName[], fits: (card: BoardDeckCard) => boolean) => CardGroup[]
  isPokemon: (card: BoardDeckCard) => boolean
}

function PokemonPanel(props: PokemonPanelProps) {
  const { open, board, cards, dataVersion, groups, isPokemon, onOpen, onChange, onClose } = props
  const { key, choose } = open
  const { side, pokemon, isActive } = findPokemon(board, key)!
  const { card: ref, energy, tools, counters, conditions } = pokemon
  const card = cards.get(ref.id)
  const { bench, benchSize } = board.sides[side]
  const benchFull = bench.length >= benchSize

  const toggle = (name: NonNullable<typeof choose>, label: string) => (
    <button
      type="button"
      aria-expanded={choose === name}
      onClick={() => onOpen({ ...open, choose: choose === name ? undefined : name })}
    >
      {label}
    </button>
  )
  const picker = (
    name: 'evolution' | 'energy' | 'tools',
    label: string,
    thing: string,
    filters: Partial<CardFilters>,
    fits: (card: BoardDeckCard) => boolean,
    onCard: (card: BoardCard) => void,
  ) =>
    choose === name && (
      <CardPicker
        label={label}
        thing={thing}
        filters={filters}
        groups={groups([side], fits)}
        dataVersion={dataVersion}
        focus
        onChoose={(card) => onCard(toBoardCard(card))}
        onDrag={name === 'energy' ? dragEnergy(side) : undefined}
      />
    )

  return (
    <Panel title={ref.name} focusTitle={!choose} onClose={onClose}>
      <p className="hint">
        {side === 'you' ? 'Your' : 'The opponent’s'} {isActive ? 'Active Pokémon' : 'Bench'} ·{' '}
        {ref.setName} {ref.number}
      </p>
      {card ? (
        <dl>
          <dt>Type</dt>
          <dd>
            {pokemonTypes(card).map((type) => (
              <EnergyIcon key={type} type={type} />
            ))}{' '}
            {pokemonHp(card) ?? '?'} HP
          </dd>
          <dt>Weakness</dt>
          <dd>
            <TypeModifiers values={card.weaknesses} />
          </dd>
          <dt>Resistance</dt>
          <dd>
            <TypeModifiers values={card.resistances} />
          </dd>
        </dl>
      ) : (
        <p className="hint">There is no card data for it.</p>
      )}
      <div className="row board-actions">
        {toggle('evolution', 'Evolve')}
        {isActive ? (
          <button
            type="button"
            aria-disabled={benchFull}
            title={benchFull ? 'The Bench is full' : undefined}
            onClick={() => onChange((last) => moveToBench(last, key))}
          >
            Move to the Bench
          </button>
        ) : (
          <button type="button" onClick={() => onChange((last) => moveToActive(last, key))}>
            Move to the Active Spot
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onChange((last) => removePokemon(last, key))
            onClose()
          }}
        >
          Remove
        </button>
      </div>
      {picker(
        'evolution',
        `Evolve ${ref.name} into`,
        'Pokémon',
        POKEMON,
        (other) => isPokemon(other) && other.earlierStages.includes(ref.name),
        (next) => {
          onChange((last) => evolvePokemon(last, key, next))
          onOpen({ kind: 'pokemon', key })
        },
      )}
      <DamageField
        counters={counters}
        onChange={(next) => onChange((last) => setCounters(last, key, next), `${key} damage`)}
      />
      <fieldset>
        <legend>Special Conditions</legend>
        {isActive ? (
          <div className="board-conditions">
            {CONDITIONS.map((condition) => (
              <Check
                key={condition}
                label={condition}
                checked={conditions.includes(condition)}
                onChange={() => onChange((last) => toggleCondition(last, key, condition))}
              />
            ))}
          </div>
        ) : (
          <p className="hint">Only the Active Pokémon can have them.</p>
        )}
      </fieldset>
      {(['energy', 'tools'] as const).map((kind) => (
        <section key={kind} aria-label={kind === 'energy' ? 'Energy' : 'Tools'}>
          <div className="row board-list-title">
            <h3>{kind === 'energy' ? `Energy (${energy.length})` : `Tools (${tools.length})`}</h3>
            {toggle(kind, kind === 'energy' ? 'Attach Energy' : 'Attach a Tool')}
          </div>
          {kind === 'tools' && tools.length > 1 && (
            <p className="hint">
              A Pokémon can hold 1 Tool, unless a card such as Rotom ex allows more.
            </p>
          )}
          {kind === 'energy'
            ? picker(
                'energy',
                'Find an Energy card',
                'Energy card',
                { kinds: ENERGY },
                isEnergy,
                // The list stays open, because a Pokémon often has several.
                (next) => onChange((last) => attach(last, key, 'energy', next)),
              )
            : picker(
                'tools',
                'Find a Tool',
                'Tool',
                { kinds: ['Tool'] },
                (other) => other.kind === 'Tool',
                (next) => {
                  onChange((last) => attach(last, key, 'tools', next))
                  onOpen({ kind: 'pokemon', key })
                },
              )}
          <Copies
            cards={pokemon[kind]}
            onAdd={(other) => onChange((last) => attach(last, key, kind, other))}
            onRemove={(id) => onChange((last) => detach(last, key, kind, id))}
          />
        </section>
      ))}
    </Panel>
  )
}

interface PanelProps {
  title: string
  /** Whether the title gets the keyboard focus. Otherwise a search field does. */
  focusTitle?: boolean
  onClose: () => void
  children: ReactNode
}

export function Panel({ title, focusTitle, onClose, children }: PanelProps) {
  return (
    <section className="board-panel" aria-label={title}>
      <div className="row board-list-title">
        <h2 key={String(focusTitle)} ref={focusTitle ? focusOnce : undefined} tabIndex={-1}>
          {title}
        </h2>
        <button type="button" title="Escape" onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </section>
  )
}

/** Runs when the element appears, not each time it is drawn. */
const focusOnce = (element: HTMLElement | null) => element?.focus({ preventScroll: true })

/** Shows what is typed while it is not an amount, and otherwise the damage on the board. */
function DamageField({
  counters,
  onChange,
}: {
  counters: number
  onChange: (counters: number) => void
}) {
  const [typed, setTyped] = useState('')
  const damage = counters * DAMAGE_PER_COUNTER
  const amount = parseAmount(typed)
  const tooMuch = amount !== null && amount > MAX_COUNTERS * DAMAGE_PER_COUNTER
  /** What the board had when the user typed something that is not an amount. */
  const [wrongAt, setWrongAt] = useState<number>()
  const showTyped = wrongAt === counters || amount === damage
  return (
    <AmountField
      label="Damage on it"
      value={showTyped && !tooMuch ? typed : String(damage)}
      onChange={(text) => {
        const next = parseAmount(text)
        setTyped(text)
        setWrongAt(next === null ? counters : undefined)
        if (next !== null) onChange(next / DAMAGE_PER_COUNTER)
      }}
    />
  )
}

interface CopiesProps {
  cards: readonly BoardCard[]
  onAdd: (card: BoardCard) => void
  onRemove: (cardId: string) => void
}

/**
 * Each different card once, with the number of copies. It belongs below a list to choose from, which
 * would otherwise move with every card.
 */
function Copies({ cards, onAdd, onRemove }: CopiesProps) {
  const counts = new Map<string, { card: BoardCard; count: number }>()
  for (const card of cards) {
    counts.set(card.id, { card, count: (counts.get(card.id)?.count ?? 0) + 1 })
  }
  return (
    <ul className="board-copies">
      {[...counts.values()].map(({ card, count }) => (
        <li key={card.id}>
          <span>
            {card.name}{' '}
            <small>
              {card.setName} {card.number}
            </small>
          </span>
          <button
            type="button"
            aria-label={`Remove one ${card.name}`}
            onClick={() => onRemove(card.id)}
          >
            −
          </button>
          <strong>{count}</strong>
          <button type="button" aria-label={`Add one ${card.name}`} onClick={() => onAdd(card)}>
            +
          </button>
        </li>
      ))}
    </ul>
  )
}
