import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  calculateDamage,
  changeWeakness,
  countingStart,
  countsEnergy,
  DAMAGE_PER_COUNTER,
  flipsForEach,
  formatDamage,
  hitsToKnockOut,
  isTera,
  mentionsIgnoring,
  parseAmount,
  printedDamage,
  WEAKNESS_CHANGES,
  workOutDamage,
  type DamageStep,
  type WeaknessChange,
} from '../../core/damage'
import { groupDeck } from '../../core/deck'
import type { CardDetails } from '../../shared/browse'
import type { Attack, Card } from '../../shared/cards'
import type { Deck, DeckCard } from '../../shared/decks'
import type { Opponent } from '../../shared/matchups'
import { CardPicture } from './CardPicture'
import { CardText, EnergyIcon } from './CardText'
import { PokemonPicker, type PokemonGroup } from './PokemonPicker'
import { TypeModifiers } from './TypeModifiers'

/** What the user enters for one attack. Amounts are kept as typed. */
const NEW_ATTACK = {
  index: 0,
  /** Null for the printed damage. */
  baseDamage: null as string | null,
  /** The helper that works out the base damage. `each` is null for the printed amount. */
  each: null as string | null,
  count: '',
  placesCounters: false,
  counters: '',
  ignoresWeakness: false,
  ignoresResistance: false,
  ignoresTargetEffects: false,
}
const NEW_TARGET = {
  effects: '',
  damageTaken: '',
  extraHp: '',
  onBench: false,
  /** Null for the printed Weakness. */
  weakness: null as WeaknessChange | null,
}

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** The open deck, if there is one. */
  deck: Deck | null
  /** Changes when the stored cards do. */
  dataVersion: string
}

/** Calculates what one attack does to one Pokémon. Nothing is saved. */
export function DamageScreen({ active, deck, dataVersion }: Props) {
  const [attackerChoice, setAttackerChoice] = useState<Choice>()
  const [targetChoice, setTargetChoice] = useState<Choice>()
  const attacker = useCard(attackerChoice, dataVersion)
  const target = useCard(targetChoice, dataVersion)
  const [move, setMove] = useState(NEW_ATTACK)
  const [attackerEffects, setAttackerEffects] = useState('')
  const [against, setAgainst] = useState(NEW_TARGET)
  const changeMove = (changes: Partial<typeof NEW_ATTACK>) =>
    setMove((last) => ({ ...last, ...changes }))
  const changeAgainst = (changes: Partial<typeof NEW_TARGET>) =>
    setAgainst((last) => ({ ...last, ...changes }))

  const { opponents, error } = useOpponents(active, dataVersion)
  const [opponentId, setOpponentId] = useState<number>()
  const opponentField = useId()
  const opponent = opponents.find(({ id }) => id === opponentId)
  const ownGroup = getPokemon('your deck', deck?.cards)
  const opponentGroup = getPokemon(opponent?.name ?? '', opponent?.cards)
  const attack = attacker.details?.card.attacks[move.index]
  const printed = attack ? printedDamage(attack) : null
  const baseText = move.baseDamage ?? (printed === null ? '' : String(printed))

  return (
    <div className="damage">
      <p className="notice">
        <strong>Not calculated:</strong> the text of attacks, Abilities, Trainers and Special
        Energy, Special Conditions, and healing or other changes between hits. Read the cards, and
        enter what they change.
      </p>
      {error && <p role="alert">{error}</p>}
      {opponents.length > 0 && (
        <div className="row damage-opponent">
          <label htmlFor={opponentField}>Opposing deck</label>
          <select
            id={opponentField}
            value={opponent?.id ?? ''}
            onChange={({ target: { value } }) =>
              setOpponentId(value === '' ? undefined : Number(value))
            }
          >
            <option value="">None</option>
            {opponents.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <span className="hint">Offers its Pokémon as attacker and as target.</span>
        </div>
      )}
      <div className="damage-columns">
        <Side
          title="Attacker"
          chosen={attacker}
          groups={[...ownGroup, ...opponentGroup]}
          dataVersion={dataVersion}
          onChoose={(id) => {
            setAttackerChoice({ id })
            setMove(NEW_ATTACK)
            setAttackerEffects('')
            // It was entered for the type of the last attacker.
            changeAgainst({ weakness: null })
          }}
        >
          {attacker.details && <Abilities card={attacker.details.card} />}
          {attacker.details && !attack && <p>This card has no attacks.</p>}
          {attacker.details && attack && (
            <>
              <AttackChoice
                attacks={attacker.details.card.attacks}
                chosen={move.index}
                onChoose={(index) => setMove({ ...NEW_ATTACK, index })}
              />
              {attack.effect && (
                <>
                  <CardText text={attack.effect} />
                  <p className="hint">This text is not calculated.</p>
                </>
              )}
              {move.placesCounters ? (
                <AmountField
                  label="Damage counters placed"
                  value={move.counters}
                  step={1}
                  onChange={(counters) => changeMove({ counters })}
                />
              ) : (
                <>
                  <AmountField
                    label="Base damage"
                    value={baseText}
                    // The helper would otherwise show a sum that is no longer used.
                    onChange={(baseDamage) => changeMove({ baseDamage, count: '' })}
                  />
                  {printed === null && (
                    <p className="hint" data-testid="enter-damage">
                      {formatDamage(attack)
                        ? `The card prints ${formatDamage(attack)}, so the damage depends on the text.`
                        : 'The card prints no damage for this attack.'}{' '}
                      Enter the total damage it does, before the changes below.
                    </p>
                  )}
                  {printed === null && (
                    <WorkItOut
                      attack={attack}
                      each={move.each}
                      count={move.count}
                      onChange={(each, count) => {
                        const worked = workOutDamage(attack, each, count)
                        changeMove({
                          each,
                          count,
                          baseDamage: worked === null ? null : String(worked),
                        })
                      }}
                    />
                  )}
                  <AmountField
                    label="Effects on the attacker, + or −"
                    value={attackerEffects}
                    signed
                    onChange={setAttackerEffects}
                  />
                </>
              )}
              <Check
                label="Places damage counters instead of doing damage"
                checked={move.placesCounters}
                onChange={(placesCounters) => changeMove({ placesCounters })}
              />
              {!move.placesCounters && (
                <>
                  <Check
                    label="Ignores Weakness"
                    checked={move.ignoresWeakness}
                    onChange={(ignoresWeakness) => changeMove({ ignoresWeakness })}
                  />
                  <Check
                    label="Ignores Resistance"
                    checked={move.ignoresResistance}
                    onChange={(ignoresResistance) => changeMove({ ignoresResistance })}
                  />
                  <Check
                    label="Ignores effects on the target"
                    checked={move.ignoresTargetEffects}
                    onChange={(ignoresTargetEffects) => changeMove({ ignoresTargetEffects })}
                  />
                  {mentionsIgnoring(attack) && (
                    <p className="notice" data-testid="ignores-reminder">
                      The text says that this damage isn’t affected by something. Tick the boxes
                      that apply.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </Side>
        <Side
          title="Target"
          chosen={target}
          // Your own Pokémon are targets for the attacks of the opposing deck.
          groups={opponent ? [...opponentGroup, ...ownGroup] : []}
          dataVersion={dataVersion}
          onChoose={(id) => {
            setTargetChoice({ id })
            setAgainst(NEW_TARGET)
          }}
        >
          {target.details && (
            <>
              <dl>
                <dt>Weakness</dt>
                <dd>
                  <TypeModifiers values={target.details.card.weaknesses} />
                </dd>
                <dt>Resistance</dt>
                <dd>
                  <TypeModifiers values={target.details.card.resistances} />
                </dd>
              </dl>
              {!move.placesCounters && (
                <>
                  <WeaknessChoice
                    value={against.weakness}
                    onChange={(weakness) => changeAgainst({ weakness })}
                  />
                  <AmountField
                    label="Effects on the target, + or −"
                    value={against.effects}
                    signed
                    onChange={(effects) => changeAgainst({ effects })}
                  />
                </>
              )}
              <AmountField
                label="Damage already on it"
                value={against.damageTaken}
                onChange={(damageTaken) => changeAgainst({ damageTaken })}
              />
              <AmountField
                label="Change of its HP, + or −"
                value={against.extraHp}
                signed
                onChange={(extraHp) => changeAgainst({ extraHp })}
              />
              <Check
                label="On the Bench"
                checked={against.onBench}
                onChange={(onBench) => changeAgainst({ onBench })}
              />
              {against.onBench && isTera(target.details.card) && !move.placesCounters && (
                <p className="notice" data-testid="tera-reminder">
                  This is a Tera Pokémon. Attacks do no damage to it on the Bench. The result does
                  not count this.
                </p>
              )}
              <Abilities card={target.details.card} />
            </>
          )}
        </Side>
        <section aria-label="Result">
          <h2>Result</h2>
          {getResult()}
        </section>
      </div>
    </div>
  )

  function getResult(): ReactNode {
    const todo: string[] = []
    const read = (name: string, text: string, options?: Parameters<typeof parseAmount>[1]) => {
      const amount = parseAmount(text, options)
      if (amount === null) todo.push(`Correct “${name}”.`)
      return amount ?? 0
    }
    const signed = { signed: true }

    if (!attacker.details) todo.push('Choose an attacker.')
    else if (!attack) todo.push('Choose an attacker that has an attack.')
    if (!target.details) todo.push('Choose a target.')
    const typed = move.placesCounters ? move.counters : baseText
    if (attack && !typed.trim()) {
      todo.push(move.placesCounters ? 'Enter the damage counters.' : 'Enter the base damage.')
    }
    const base = move.placesCounters
      ? read('Damage counters placed', typed, { step: 1 }) * DAMAGE_PER_COUNTER
      : read('Base damage', typed)
    const fromAttacker = move.placesCounters
      ? 0
      : read('Effects on the attacker', attackerEffects, signed)
    const fromTarget = move.placesCounters
      ? 0
      : read('Effects on the target', against.effects, signed)
    const damageTaken = read('Damage already on it', against.damageTaken)
    const extraHp = read('Change of its HP', against.extraHp, signed)

    if (todo.length > 0 || !attacker.details || !target.details) {
      return (
        <ul>
          {todo.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )
    }
    const { hp, weaknesses, resistances } = target.details.card
    const attackerTypes = attacker.details.card.types
    const result = move.placesCounters
      ? { known: true as const, damage: base, steps: [] }
      : calculateDamage({
          attackerTypes,
          weaknesses:
            against.weakness === null
              ? weaknesses
              : changeWeakness(attackerTypes, against.weakness),
          resistances,
          baseDamage: base,
          attackerEffects: fromAttacker,
          targetEffects: fromTarget,
          onBench: against.onBench,
          ignoresWeakness: move.ignoresWeakness,
          ignoresResistance: move.ignoresResistance,
          ignoresTargetEffects: move.ignoresTargetEffects,
        })
    if (!result.known) return <p className="not-legal">{result.problem}</p>
    return (
      <Outcome
        damage={result.damage}
        steps={result.steps}
        remainingHp={hp === null ? null : hp + extraHp - damageTaken}
      />
    )
  }
}

interface OutcomeProps {
  damage: number
  /** Empty when damage counters are placed. */
  steps: DamageStep[]
  /** Before the attack. Null when the card data has no HP. */
  remainingHp: number | null
}

function Outcome({ damage, steps, remainingHp }: OutcomeProps) {
  const hits = remainingHp === null ? null : hitsToKnockOut(remainingHp, damage)
  return (
    <>
      <dl className="stat">
        <dt>Damage</dt>
        <dd data-testid="damage">{damage}</dd>
        <dt>Hits to Knock Out</dt>
        <dd data-testid="hits">{hits || '–'}</dd>
      </dl>
      <p data-testid="hits-detail">
        {remainingHp === null
          ? 'The card data has no HP for the target.'
          : hits === 0
            ? 'The target has no HP left before this attack.'
            : hits === null
              ? 'This attack never Knocks Out the target.'
              : hits === 1
                ? `The target has ${remainingHp} HP left, so 1 hit is enough.`
                : `The target has ${remainingHp} HP left, and ${remainingHp - damage} HP after 1 hit.`}
      </p>
      {hits !== null && hits > 1 && (
        <p className="hint">
          Every hit is counted with the same damage, and nothing is healed in between.
        </p>
      )}
      {steps.length > 0 ? (
        <table className="damage-steps">
          <caption>How it is calculated</caption>
          <thead>
            <tr>
              <th scope="col">Step</th>
              <th scope="col">Change</th>
              <th scope="col">Damage</th>
            </tr>
          </thead>
          <tbody>
            {steps.map(({ name, change, damage }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{change}</td>
                <td>{damage}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="hint">
          Weakness, Resistance and effects on damage do not count for damage counters that an attack
          places.
        </p>
      )}
      {steps.length > 0 && damage === 0 && (
        <p className="hint">The steps stop when the damage is 0.</p>
      )}
    </>
  )
}

/** The Pokémon of a deck as one group, or nothing when it has none. */
function getPokemon(deck: string, cards: readonly DeckCard[] = []): PokemonGroup[] {
  const pokemon = groupDeck(cards).find(({ kind }) => kind === 'Pokemon')?.cards
  return pokemon ? [{ deck, cards: pokemon }] : []
}

/** The opposing decks with a card list. They change on another screen. */
function useOpponents(active: boolean, dataVersion: string) {
  const [opponents, setOpponents] = useState<Opponent[]>([])
  const [error, setError] = useState<string>()
  useEffect(() => {
    if (!active) return
    window.api.listOpponents().then(
      (all) => {
        setOpponents(all.filter(({ cards }) => cards.length > 0))
        setError(undefined)
      },
      (reason: unknown) => setError(String(reason)),
    )
  }, [active, dataVersion])
  return { opponents, error }
}

/** A new object for every choice, so choosing the same card again loads it again. */
interface Choice {
  id: string
}

interface ChosenCard {
  /** Null when the card is not stored. Undefined while nothing is chosen or it is loading. */
  details: CardDetails | null | undefined
  error: string | undefined
}

function useCard(choice: Choice | undefined, dataVersion: string): ChosenCard {
  const [loaded, setLoaded] = useState<{ choice: Choice } & ChosenCard>()
  useEffect(() => {
    if (!choice) return
    let current = true
    window.api.getCard(choice.id).then(
      (details) => current && setLoaded({ choice, details, error: undefined }),
      (reason: unknown) =>
        current && setLoaded({ choice, details: undefined, error: String(reason) }),
    )
    return () => {
      current = false
    }
  }, [choice, dataVersion])
  // The last loaded card can be another one, while the next is loading.
  return loaded && loaded.choice === choice ? loaded : { details: undefined, error: undefined }
}

interface SideProps {
  title: 'Attacker' | 'Target'
  chosen: ChosenCard
  groups: readonly PokemonGroup[]
  dataVersion: string
  onChoose: (id: string) => void
  /** Shown below the chosen card. */
  children: ReactNode
}

/** One of the two Pokémon: a search, or the chosen card. */
function Side({ title, chosen, groups, dataVersion, onChoose, children }: SideProps) {
  const [choosing, setChoosing] = useState(true)
  /** Whether the user pressed a button here that is gone now, so the focus must move. */
  const moveFocus = useRef(false)
  const { details, error } = chosen
  const show = (next: boolean) => {
    moveFocus.current = true
    setChoosing(next)
  }
  const gone = details === null
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {error && <p role="alert">{error}</p>}
      {gone && <p>This card is no longer in the card data.</p>}
      {choosing || gone || error ? (
        <>
          <PokemonPicker
            label={`Find the ${title.toLowerCase()}`}
            groups={groups}
            dataVersion={dataVersion}
            focus={choosing && details != null}
            onChoose={(id) => {
              onChoose(id)
              show(false)
            }}
          />
          {details && (
            <button type="button" onClick={() => show(false)}>
              Keep {details.card.name}
            </button>
          )}
        </>
      ) : (
        details && (
          <>
            <div className="chosen-pokemon">
              <CardPicture
                key={details.card.id}
                card={{ ...details.card, setName: details.set.name }}
              />
              <div>
                <h3>{details.card.name}</h3>
                <p className="row">
                  {details.card.hp !== null && <strong>{details.card.hp} HP</strong>}
                  {details.card.types.map((type) => (
                    <EnergyIcon key={type} type={type} />
                  ))}
                </p>
                <p>
                  {details.set.name} {details.card.number}
                </p>
                <button
                  type="button"
                  ref={(button) => {
                    if (button && moveFocus.current) button.focus()
                    moveFocus.current = false
                  }}
                  onClick={() => show(true)}
                >
                  Change {title.toLowerCase()}
                </button>
              </div>
            </div>
            {children}
          </>
        )
      )}
    </section>
  )
}

/** They can change the damage, but the user must enter how. */
function Abilities({ card }: { card: Card }) {
  return card.abilities.map((ability, index) => (
    <div key={index}>
      <h3>
        <span className="ability">{ability.type}</span> {ability.name}
      </h3>
      {ability.effect && <CardText text={ability.effect} />}
      <p className="hint">This text is not calculated.</p>
    </div>
  ))
}

interface AttackChoiceProps {
  attacks: Attack[]
  chosen: number
  onChoose: (index: number) => void
}

function AttackChoice({ attacks, chosen, onChoose }: AttackChoiceProps) {
  const group = useId()
  return (
    <fieldset>
      <legend>Attack</legend>
      {attacks.map((attack, index) => (
        <label key={index} className="attack-choice">
          <input
            type="radio"
            name={group}
            checked={index === chosen}
            onChange={() => onChoose(index)}
          />
          <span className="cost">
            {attack.cost.length
              ? attack.cost.map((type, position) => <EnergyIcon key={position} type={type} />)
              : 'Free'}
          </span>
          <span className="attack-name">{attack.name}</span>
          <span>{formatDamage(attack)}</span>
        </label>
      ))}
    </fieldset>
  )
}

interface WorkItOutProps {
  attack: Attack
  /** Null for the printed amount, if there is one. */
  each: string | null
  count: string
  onChange: (each: string, count: string) => void
}

/** Does the arithmetic for an attack that counts something. The user reads the text and counts. */
function WorkItOut({ attack, each, count, onChange }: WorkItOutProps) {
  const { start, less, each: printed } = countingStart(attack)
  const amount = each ?? (printed === null ? '' : String(printed))
  const worked = workOutDamage(attack, amount, count)
  return (
    <fieldset className="work-it-out">
      <legend>Work it out (optional)</legend>
      <AmountField
        label={less ? 'Less damage for each' : 'Damage for each'}
        value={amount}
        onChange={(next) => onChange(next, count)}
      />
      <AmountField
        label="How many"
        value={count}
        step={1}
        onChange={(next) => onChange(amount, next)}
      />
      <p className="hint" data-testid="worked-out">
        {start > 0 && `${start} ${less ? '−' : '+'} `}
        {amount.trim() || '?'} × {count.trim() || '?'}
        {worked !== null && ` = ${worked}`}
      </p>
      {countsEnergy(attack) && (
        <p className="notice" data-testid="energy-reminder">
          {flipsForEach(attack)
            ? 'Flip a coin for each Energy that is provided, not for each card, and enter the number of heads.'
            : 'Count the Energy that is provided, not the cards.'}{' '}
          With Meganium’s Wild Growth, each Basic Grass Energy card on your Pokémon counts as 2.
        </p>
      )}
    </fieldset>
  )
}

interface WeaknessChoiceProps {
  /** Null for the printed Weakness. */
  value: WeaknessChange | null
  onChange: (value: WeaknessChange | null) => void
}

/** For cards that change a Weakness, such as Lillie's Clefairy ex. */
function WeaknessChoice({ value, onChange }: WeaknessChoiceProps) {
  const field = useId()
  return (
    <div className="damage-field">
      <label htmlFor={field}>Weakness to this attacker</label>
      <select
        id={field}
        value={value ?? ''}
        onChange={(event) =>
          onChange(WEAKNESS_CHANGES.find((change) => change === event.target.value) ?? null)
        }
      >
        <option value="">As printed</option>
        {WEAKNESS_CHANGES.map((change) => (
          <option key={change}>{change}</option>
        ))}
      </select>
    </div>
  )
}

interface AmountFieldProps {
  label: string
  value: string
  /** The amount must be a multiple of this. */
  step?: number
  /** Whether it can be below 0. */
  signed?: boolean
  onChange: (value: string) => void
}

function AmountField({ label, value, step, signed, onChange }: AmountFieldProps) {
  const field = useId()
  const wrong = parseAmount(value, { step, signed }) === null
  return (
    <>
      <div className="damage-field">
        <label htmlFor={field}>{label}</label>
        <input
          id={field}
          type="text"
          maxLength={5}
          autoComplete="off"
          value={value}
          aria-invalid={wrong}
          aria-describedby={wrong ? `${field}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {wrong && (
        <p id={`${field}-error`} className="hint not-legal">
          {step === 1 ? 'Enter a whole number.' : 'Enter a multiple of 10, such as 30'}
          {step !== 1 && (signed ? ' or −30.' : '.')}
        </p>
      )}
    </>
  )
}

interface CheckProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

function Check({ label, checked, onChange }: CheckProps) {
  return (
    <label className="damage-check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  )
}
