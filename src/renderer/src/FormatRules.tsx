import { useEffect, useState } from 'react'
import type { AffectedDeck } from '../../shared/decks'
import type { FormatRules as Rules, RuleChange } from '../../shared/legality'
import { formatDate } from './labels'

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** Changes when the stored cards or their legality do. */
  dataVersion: string
  onOpenDeck: (id: number) => void
  /** The rules changed, and with them the legality of cards. */
  onChange: () => void
}

const STATE_LABELS: Record<Rules['periods'][number]['state'], string> = {
  past: 'Ended',
  current: 'Now',
  coming: 'Coming',
}

/** The legal regulation marks by date, and what other marks would do to the saved decks. */
export function FormatRules({ active, dataVersion, onOpenDeck, onChange }: Props) {
  const [rules, setRules] = useState<Rules>()
  /** What to try. Starts with the current marks. */
  const [change, setChange] = useState<RuleChange>()
  const [preview, setPreview] = useState<{ change: RuleChange; decks: AffectedDeck[] }>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!active) return
    window.api.getFormatRules().then(
      (next) => {
        setRules(next)
        setChange((last) => last ?? suggestChange(next))
      },
      (reason: unknown) => setError(String(reason)),
    )
  }, [active, dataVersion])

  const complete = !!change && isRealDate(change.from) && change.marks.length > 0
  useEffect(() => {
    if (!active || !change || !complete) return
    // An answer that arrives after the next change is out of date.
    let current = true
    window.api.previewRuleChange(change).then(
      (decks) => {
        if (!current) return
        setPreview({ change, decks })
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [active, change, complete, dataVersion])

  async function run(action: () => Promise<void>) {
    try {
      await action()
      setError(undefined)
      onChange()
    } catch (reason) {
      setError(String(reason))
    }
  }

  if (!rules || !change) return error ? <p role="alert">{error}</p> : null

  const known = rules.periods.some(
    ({ from, marks }) => from === change.from && marks.join() === change.marks.join(),
  )
  const setMark = (mark: string, legal: boolean) =>
    setChange({
      ...change,
      marks: rules.marks.filter((other) => (other === mark ? legal : change.marks.includes(other))),
    })

  return (
    <div className="format-rules">
      <h2>{rules.name} rules</h2>
      <ul className="decks" aria-label="Rules by date">
        {rules.periods.map(({ from, marks, own, official, state }) => (
          <li key={from} aria-label={`Rules from ${formatDate(from)}`}>
            <div className="deck-name">
              <strong>
                {STATE_LABELS[state]}: marks {marks.join(', ')}
              </strong>
              <span>
                From {formatDate(from)}
                {own && ' · added by you'}
              </span>
              {official && (
                <span className="not-yet-legal">
                  Overrides the official rules for this date: marks {official.join(', ')}. Remove
                  your change to use them.
                </span>
              )}
            </div>
            {own && (
              <button
                type="button"
                onClick={() => void run(() => window.api.deleteRuleChange(from))}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      <h2>Try a rotation</h2>
      <p>
        Choose a date and the regulation marks that are legal from then on, to see which of your
        decks lose cards. The first date shown is only a guess. Nothing changes until you save.
      </p>
      <div className="row rule-change">
        <label>
          From{' '}
          <input
            type="date"
            value={change.from}
            onChange={(event) => setChange({ ...change, from: event.target.value })}
          />
        </label>
        <fieldset>
          <legend>Legal marks</legend>
          <div className="row">
            {rules.marks.map((mark) => (
              <label key={mark}>
                <input
                  type="checkbox"
                  checked={change.marks.includes(mark)}
                  onChange={(event) => setMark(mark, event.target.checked)}
                />
                {mark}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="button"
          disabled={!complete || known}
          onClick={() => void run(() => window.api.saveRuleChange(change))}
        >
          Save as a rule
        </button>
      </div>
      {complete && !known && change.from <= rules.today && (
        <p className="not-yet-legal">
          This date is not in the future, so saving can change what is legal now.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!complete ? (
        <p>Choose a full date and at least one mark.</p>
      ) : (
        preview && <Preview {...preview} onOpenDeck={onOpenDeck} />
      )}
    </div>
  )
}

interface PreviewProps {
  change: RuleChange
  decks: AffectedDeck[]
  onOpenDeck: (id: number) => void
}

function Preview({ change, decks, onOpenDeck }: PreviewProps) {
  const when = `from ${formatDate(change.from)} with marks ${change.marks.join(', ')}`
  return (
    <section aria-label="Rotation preview">
      <p role="status">
        {decks.length === 0
          ? `None of your decks lose cards ${when}.`
          : `${decks.length} of your decks ${decks.length === 1 ? 'loses' : 'lose'} cards ${when}.`}
      </p>
      <ul className="decks">
        {decks.map(({ id, name, cards }) => (
          <li key={id} aria-label={name}>
            <div className="deck-name">
              <strong>{name}</strong>
              <span className="not-legal">{cards.join(', ')}</span>
            </div>
            <button type="button" onClick={() => onOpenDeck(id)}>
              Open
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The current marks, a whole number of years after they started, because rotation is yearly. */
function suggestChange({ today, periods }: Rules): RuleChange {
  const current = periods.find(({ state }) => state === 'current')
  const date = new Date(current?.from ?? today)
  while (date.toISOString().slice(0, 10) <= today) date.setUTCFullYear(date.getUTCFullYear() + 1)
  return { from: date.toISOString().slice(0, 10), marks: current?.marks ?? [] }
}

/** False while a year is being typed, which gives dates such as 0002-04-10. */
const isRealDate = (date: string) => /^2\d{3}-\d\d-\d\d$/.test(date)
