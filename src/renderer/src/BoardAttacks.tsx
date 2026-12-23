import { useId } from 'react'
import type {
  AttackOutcome,
  AttackResult,
  KnownOutcome,
  SideAttacks,
} from '../../core/board/attacks'
import type { Question } from '../../core/board/attackTexts'
import {
  applyDamage,
  setAttackEntry,
  setTarget,
  setTextEffect,
  type AttackEntry,
  type Board,
  type SideName,
  type TextEffect,
} from '../../core/board/state'
import { countTexts, isCounted, type BoardText, type TextPlace } from '../../core/board/texts'
import { formatDamage, printedDamage, WEAKNESS_CHANGES } from '../../core/damage'
import { AmountField, Check } from './AmountField'
import { CardText, EnergyIcon } from './CardText'
import { DamageSteps } from './DamageSteps'
import { countLabel } from './labels'

/** `field` joins changes in a row into one step for Undo. */
export type ChangeBoard = (change: (board: Board) => Board, field?: string) => void

interface Props {
  side: SideName
  board: Board
  result: SideAttacks
  /** Whether the results are those of the board on screen, so that they can be applied to it. */
  current: boolean
  onChange: ChangeBoard
}

/** What every attack of one Active Pokémon does on this board. */
export function BoardAttacks({ side, board, result, current, onChange }: Props) {
  const field = useId()
  const owner = side === 'you' ? 'your' : 'the opponent’s'
  const { attacker, target, onBench, texts, attacks, problem, notes } = result
  const { active, bench } = board.sides[side === 'you' ? 'opponent' : 'you']
  const open = countTexts(texts)
  const lastTurn = texts.filter((text) => text.lastTurn)
  const unread = texts.filter(({ rest, lastTurn }) => rest !== null && !lastTurn)
  const read = texts.filter(({ rest }) => rest === null)
  const counted = read.filter((text) => text.counted !== null)
  const harmless = read.filter((text) => text.counted === null)
  return (
    <section className="board-attacks" aria-label={`Attacks of ${owner} Active Pokémon`}>
      <h2>
        Attacks of {owner} {attacker?.card.name ?? 'Active Pokémon'}
      </h2>
      {(active || bench.length > 0) && (
        <div className="damage-field">
          <label htmlFor={field}>Target</label>
          <select
            id={field}
            value={onBench ? target!.key : ''}
            onChange={({ target: { value } }) =>
              onChange((last) => setTarget(last, side, value === '' ? null : Number(value)))
            }
          >
            <option value="">
              {active ? `${active.card.name} (Active)` : 'No Active Pokémon'}
            </option>
            {bench.map(({ key, card }, index) => (
              <option key={key} value={key}>
                {card.name} (Bench {index + 1})
              </option>
            ))}
          </select>
        </div>
      )}
      {problem && <p>{problem}</p>}
      {notes.map((note) => (
        <p key={note} className="hint">
          {note}
        </p>
      ))}
      {attacks.map((attack) => (
        <AttackCard
          key={attack.key}
          result={attack}
          onChange={onChange}
          onApply={
            current && target
              ? (damage) => onChange((last) => applyDamage(last, target.key, damage))
              : undefined
          }
        />
      ))}
      {attacks.length > 0 && texts.length > 0 && (
        <details className="board-texts">
          <summary>
            Other texts in play:{' '}
            <span className={open ? 'not-yet-legal' : 'legal'}>
              {open ? `${open} of ${texts.length - lastTurn.length} not counted` : 'all counted'}
            </span>
          </summary>
          {unread.length > 0 && (
            <section aria-label="Texts for you to enter">
              <p className="hint">
                The app does not recognise all of these texts. Say what each one does to these
                attacks against this target. What you enter does not change with the board, so check
                it again when the text counts something.
              </p>
              <ul>
                {unread.map((text) => (
                  <TextEntry key={text.key} text={text} side={side} onChange={onChange} />
                ))}
              </ul>
            </section>
          )}
          {lastTurn.length > 0 && (
            <section aria-label="Attacks of the last turn">
              <h3>Attacks of the last turn</h3>
              <p className="hint">
                These count only when you say what they do now, because the board does not know
                which attack was used.
              </p>
              <ul>
                {lastTurn.map((text) => (
                  <TextEntry key={text.key} text={text} side={side} onChange={onChange} />
                ))}
              </ul>
            </section>
          )}
          {counted.length > 0 && (
            <section aria-label="Counted by the app">
              <h3>Counted by the app</h3>
              <ul>
                {counted.map((text) => (
                  <li key={text.key} aria-label={nameOf(text)}>
                    <TextTitle text={text} side={side} />
                    <p data-testid="text-counted">
                      {text.counted!.length
                        ? [...new Set(text.counted)].join(' · ')
                        : 'Changes nothing for these attacks now'}
                    </p>
                    {text.text && <CardText text={text.text} />}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {harmless.length > 0 && (
            <section aria-label="Never change damage">
              <h3>Never change damage</h3>
              <ul>
                {harmless.map((text) => (
                  <li key={text.key} aria-label={nameOf(text)}>
                    <TextTitle text={text} side={side} />
                    {text.text && <CardText text={text.text} />}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </details>
      )}
    </section>
  )
}

interface AttackCardProps {
  result: AttackResult
  onChange: ChangeBoard
  /** Puts damage on the target. Left out when that is not possible now. */
  onApply: ((damage: number) => void) | undefined
}

function AttackCard({ result, onChange, onApply }: AttackCardProps) {
  const { key, attack, from, cost, costChanges, entry, outcome, notCounted, warnings } = result
  const { highest, unlimited, questions, rest } = result
  const change = (changes: Partial<AttackEntry>, field?: string) =>
    onChange((board) => setAttackEntry(board, key, changes), field && `${key} ${field}`)
  const printed = attack.effect && rest === null ? null : printedDamage(attack)
  /** Whether the app counts a part of the text, so that the user enters only the other part. */
  const isPart = rest !== null && rest.length < (attack.effect?.length ?? 0)
  return (
    <article className="board-attack" aria-label={attack.name}>
      <div className="board-attack-title">
        <span className="cost">
          {cost.length
            ? cost.map((type, position) => <EnergyIcon key={position} type={type} />)
            : 'Free'}
        </span>
        <strong>{attack.name}</strong>
        <span>{formatDamage(attack)}</span>
        <output data-testid="attack-damage" className={notCounted ? 'not-yet-legal' : undefined}>
          {outcome.known ? damageOf(outcome) : ''}
          {highest && (unlimited ? ' or more' : `–${damageOf(highest)}`)}
          {(!outcome.known || notCounted > 0) && '?'}
        </output>
      </div>
      {from && <p className="hint">From {from}.</p>}
      {costChanges.length > 0 && (
        <p className="hint" data-testid="attack-cost">
          Cost changed by {costChanges.join(', ')}.
        </p>
      )}
      <p data-testid="attack-outcome">
        {highest && 'At least: '}
        {describe(outcome)}
      </p>
      {highest && !unlimited && <p data-testid="attack-highest">At most: {describe(highest)}</p>}
      {questions.map((question) => (
        <Answer
          key={question.key}
          question={question}
          value={entry.answers[question.key] ?? ''}
          onChange={(answer) =>
            change(
              { answers: { ...entry.answers, [question.key]: answer } },
              question.kind === 'number' ? `answer ${question.key}` : undefined,
            )
          }
        />
      ))}
      {outcome.known && !highest && outcome.applied > 0 && (
        <button
          type="button"
          className="board-apply"
          aria-label={`Apply ${outcome.applied} damage of ${attack.name}`}
          title={
            'Puts this damage on the target, and changes nothing else.' +
            (notCounted ? ' Texts that are not counted can make it wrong.' : '')
          }
          aria-disabled={!onApply}
          // The second click of a double click would put it there twice.
          onClick={(event) => event.detail <= 1 && onApply?.(outcome.applied)}
        >
          Apply
        </button>
      )}
      {notCounted > 0 && (
        <p className="not-yet-legal" data-testid="attack-incomplete">
          ! Incomplete: {countLabel(notCounted, 'text')} not counted
        </p>
      )}
      {(entry.complete || !!entry.baseDamage?.trim()) && (
        <p className="hint" data-testid="attack-entered">
          Uses what you entered for this attack. Check it again when the board changes.
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} className="hint">
          {warning}
        </p>
      ))}
      <details>
        <summary>{attack.effect ? 'Text and steps' : 'Steps'}</summary>
        {attack.effect && <CardText text={attack.effect} />}
        <AmountField
          label="Base damage"
          value={entry.baseDamage ?? (printed === null ? '' : String(printed))}
          placeholder={outcome.known && !highest ? String(outcome.steps[0]?.damage ?? '') : ''}
          onChange={(baseDamage) => change({ baseDamage }, 'base')}
        />
        {rest !== null && (
          <>
            {isPart && (
              <>
                <p className="hint">
                  The app counts a part of the text. Enter only what this does:
                </p>
                <CardText text={rest} />
              </>
            )}
            <AmountField
              label="Damage counters it also puts on the target"
              value={entry.counters}
              step={1}
              onChange={(counters) => change({ counters }, 'counters')}
            />
            <Check
              label="Ignores Weakness"
              checked={entry.ignoresWeakness}
              onChange={(ignoresWeakness) => change({ ignoresWeakness })}
            />
            <Check
              label="Ignores Resistance"
              checked={entry.ignoresResistance}
              onChange={(ignoresResistance) => change({ ignoresResistance })}
            />
            <Check
              label="Ignores effects on the target"
              checked={entry.ignoresTargetEffects}
              onChange={(ignoresTargetEffects) => change({ ignoresTargetEffects })}
            />
            <Check
              label="This is all that the text does to the damage"
              checked={entry.complete}
              onChange={(complete) => change({ complete })}
            />
          </>
        )}
        {highest && <p className="hint">These are the steps of the least damage.</p>}
        {outcome.known && <DamageSteps steps={outcome.steps} />}
        {outcome.known && outcome.counters > 0 && (
          <p className="hint">
            Then {outcome.counters / 10} damage counters, which skip every step: +{outcome.counters}
            .
          </p>
        )}
        {outcome.known && outcome.countersPreventedBy && (
          <p className="hint">
            What the text does to the target is prevented by {outcome.countersPreventedBy}.
          </p>
        )}
      </details>
    </article>
  )
}

const damageOf = ({ knocksOut, total }: KnownOutcome) => (knocksOut ? 'KO' : total)

interface AnswerProps {
  question: Question
  /** As typed or chosen. Empty when it is not answered. */
  value: string
  onChange: (value: string) => void
}

/** Something that the board does not hold. Without an answer, the attack shows a range. */
function Answer({ question, value, onChange }: AnswerProps) {
  const field = useId()
  const { label, kind, min, max, step } = question
  if (kind === 'number') {
    const limits = max === null ? `${min} or more` : `${min} to ${max}`
    return (
      <AmountField label={`${label} (${limits})`} value={value} step={step} onChange={onChange} />
    )
  }
  return (
    <div className="damage-field">
      <label htmlFor={field}>{label}</label>
      <select id={field} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Not answered</option>
        <option value="1">Yes</option>
        <option value="0">No</option>
      </select>
    </div>
  )
}

function describe(outcome: AttackOutcome): string {
  if (!outcome.known) return outcome.problem
  const { remainingHp, hits, total, survivesBy, knocksOut } = outcome
  if (knocksOut && hits !== 0) return 'Its text Knocks Out the target'
  if (remainingHp === null) return 'The card data has no HP for the target.'
  if (hits === 0) return 'The target has no HP left before this attack.'
  if (hits === null && total > 0) return `${remainingHp - total} of ${remainingHp} HP left`
  if (hits === null) return `No damage. The target has ${remainingHp} HP left.`
  if (survivesBy) return `10 HP left, because of ${survivesBy} · ${hits} hits to Knock Out`
  if (hits === 1) return `Knocks Out (${remainingHp} HP left before the attack)`
  return `${remainingHp - total} of ${remainingHp} HP left · ${hits} hits to Knock Out`
}

const PLACES: Record<TextPlace, Record<SideName, string>> = {
  attacker: { you: 'Your Active Pokémon', opponent: 'The opponent’s Active Pokémon' },
  target: { you: 'The target', opponent: 'The target' },
  'own Pokémon': { you: 'Your Bench', opponent: 'The opponent’s Bench' },
  'other Pokémon': { you: 'The opponent’s other Pokémon', opponent: 'Your other Pokémon' },
  stadium: { you: 'Stadium', opponent: 'Stadium' },
  'own played': { you: 'Played by you this turn', opponent: 'Played by the opponent this turn' },
  'other played': { you: 'Played by the opponent this turn', opponent: 'Played by you this turn' },
}

interface TextEntryProps {
  text: BoardText
  side: SideName
  onChange: ChangeBoard
}

const nameOf = ({ source, title }: BoardText) => (title ? `${source}, ${title}` : source)

/** What the text is on, and where. */
function TextTitle({ text, side }: { text: BoardText; side: SideName }) {
  const { source, title, place, copies } = text
  return (
    <>
      <strong>{title ?? source}</strong>
      <span className="hint">
        {title && `${source} · `}
        {PLACES[place][side]}
        {copies > 1 && ` · ${copies} copies`}
      </span>
    </>
  )
}

/** One text that the app does not recognise, and the choice of what it does. */
function TextEntry({ text, side, onChange }: TextEntryProps) {
  const field = useId()
  const { key, copies, rest, counted, harmless, effect, lastTurn } = text
  const choice = harmless
    ? 'never'
    : effect?.kind === 'weakness'
      ? `weakness ${effect.change}`
      : (effect?.kind ?? '')
  const set = (next: Parameters<typeof setTextEffect>[2], joined?: string) =>
    onChange((board) => setTextEffect(board, text, next), joined)
  return (
    <li aria-label={nameOf(text)}>
      <TextTitle text={text} side={side} />
      {copies > 1 && <p className="hint">Enter what the {copies} copies do together.</p>}
      {text.text ? <CardText text={text.text} /> : <p>The card data does not have this text.</p>}
      {counted && (
        <>
          <p className="hint">
            The app counts a part of it{counted.length > 0 && `: ${counted.join(' · ')}`}. Enter
            only what this does:
          </p>
          <CardText text={rest!} />
        </>
      )}
      <label htmlFor={field}>What it does</label>
      <select
        id={field}
        className={isCounted(text) ? undefined : 'not-yet-legal'}
        value={choice}
        onChange={(event) => set(readChoice(event.target.value))}
      >
        <option value="">{lastTurn ? 'Not used last turn' : 'Not counted yet'}</option>
        <option value="none">Nothing to these attacks</option>
        {!lastTurn && <option value="never">Never changes damage</option>}
        <option value="attacker">Changes the damage, before Weakness</option>
        <option value="target">Changes the damage, after Resistance</option>
        <option value="hp">Changes the HP of the target</option>
        {WEAKNESS_CHANGES.map((change) => (
          <option key={change} value={`weakness ${change}`}>
            Weakness of the target: {change}
          </option>
        ))}
        <option value="prevents">Prevents all damage to the target</option>
      </select>
      {effect && 'amount' in effect && (
        <AmountField
          label="Amount, + or −"
          value={effect.amount}
          signed
          onChange={(amount) => set({ kind: effect.kind, amount }, `${key} amount`)}
        />
      )}
    </li>
  )
}

function readChoice(choice: string): TextEffect | 'never' | null {
  const change = WEAKNESS_CHANGES.find((value) => choice === `weakness ${value}`)
  if (change) return { kind: 'weakness', change }
  switch (choice) {
    case 'never':
      return 'never'
    case 'none':
    case 'prevents':
      return { kind: choice }
    case 'attacker':
    case 'target':
    case 'hp':
      return { kind: choice, amount: '' }
    default:
      return null
  }
}
