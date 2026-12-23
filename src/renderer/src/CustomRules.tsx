import { useEffect, useState, type ReactNode } from 'react'
import { MAX_DECK_NAME } from '../../shared/decks'
import { MAX_BANLIST, type BanEntry, type RuleSet } from '../../shared/ruleSets'
import type { RuleSets } from './formatContext'
import { countLabel } from './labels'

interface Props {
  /** Whether this screen is shown. */
  active: boolean
  /** Changes when the stored cards or their legality do. */
  dataVersion: string
  ruleSets: RuleSets
  /** Shows the cards that the rules in use allow. */
  onShowLegal: () => void
}

/** Rules in the editor. Without an id, they are new. */
type Draft = Pick<RuleSet, 'name' | 'banlist'> & { id?: number }

/** The user's own tournament rules: Standard with a banlist. */
export function CustomRules({ active, dataVersion, ruleSets, onShowLegal }: Props) {
  const { list, error, run, choose } = ruleSets
  const [draft, setDraft] = useState<Draft>()
  /** The rules whose deletion must be confirmed. */
  const [deleting, setDeleting] = useState<number>()

  async function save({ id, name, banlist }: Draft) {
    const saved = await run(() =>
      id === undefined
        ? window.api.createRuleSet(name, banlist)
        : window.api.updateRuleSet(id, name, banlist),
    )
    if (saved) setDraft(undefined)
  }
  async function showLegal(id: number) {
    if (await choose(id)) onShowLegal()
  }

  return (
    <div className="custom-rules">
      <h2>Custom rules</h2>
      <p>
        For tournaments that play Standard with their own banlist. While you use such rules, the
        whole app follows them: the card list, the card pages and the check of every deck.
      </p>
      {error && <p role="alert">{error}</p>}
      {draft ? (
        <Editor
          key={draft.id ?? 'new'}
          start={draft}
          active={active}
          dataVersion={dataVersion}
          onSave={save}
          onCancel={() => setDraft(undefined)}
        />
      ) : (
        <>
          <button type="button" onClick={() => setDraft({ name: '', banlist: '' })}>
            Add rules
          </button>
          <ul className="decks" aria-label="Custom rules">
            {list.map((rules) => {
              const { id, name } = rules
              return (
                <li key={id} aria-label={name}>
                  <div className="deck-name">
                    <strong>{name}</strong>
                    {rules.active && <span className="legal">In use</span>}
                  </div>
                  {deleting === id ? (
                    // The key makes these new buttons. Otherwise, "Keep" would not get the focus.
                    <div key="question" className="row">
                      <span>Delete these rules for good?</span>
                      <button
                        type="button"
                        onClick={() => void run(() => window.api.deleteRuleSet(id))}
                      >
                        Yes, delete
                      </button>
                      <button type="button" autoFocus onClick={() => setDeleting(undefined)}>
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="row">
                      <button type="button" onClick={() => void showLegal(id)}>
                        Show legal cards
                      </button>
                      <button type="button" onClick={() => void choose(rules.active ? null : id)}>
                        {rules.active ? 'Back to Standard' : 'Use'}
                      </button>
                      <button type="button" onClick={() => setDraft(rules)}>
                        Edit
                      </button>
                      <button type="button" onClick={() => setDeleting(id)}>
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

interface EditorProps {
  start: Draft
  active: boolean
  dataVersion: string
  onSave: (draft: Draft) => Promise<void>
  onCancel: () => void
}

function Editor({ start, active, dataVersion, onSave, onCancel }: EditorProps) {
  const [name, setName] = useState(start.name)
  const [banlist, setBanlist] = useState(start.banlist)
  const [preview, setPreview] = useState<{ banlist: string; entries: BanEntry[] }>()
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!active) return
    // An answer that arrives after the next change is out of date.
    let current = true
    window.api.previewBanlist(banlist).then(
      (entries) => {
        if (!current) return
        setPreview({ banlist, entries })
        setError(undefined)
      },
      (reason: unknown) => current && setError(String(reason)),
    )
    return () => {
      current = false
    }
  }, [active, banlist, dataVersion])

  async function save() {
    setSaving(true)
    await onSave({ ...start, name, banlist })
    setSaving(false)
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="row">
        <input
          type="text"
          aria-label="Name of the rules"
          placeholder="Name of the rules"
          value={name}
          maxLength={MAX_DECK_NAME}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={saving || !name.trim()}>
          Save rules
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p>
        Paste the banlist, one card per line. A name bans every card with exactly that name. To ban
        only one of them, add its Ability or attack in brackets: Banette (Hide &apos;n&apos; Sneak).
      </p>
      <label>
        Banned cards
        <textarea
          rows={12}
          value={banlist}
          maxLength={MAX_BANLIST}
          spellCheck={false}
          onChange={(event) => setBanlist(event.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <Preview
          {...preview}
          // The places of the entries belong to the text that was read.
          disabled={preview.banlist !== banlist}
          onChange={setBanlist}
        />
      )}
    </form>
  )
}

interface PreviewProps {
  banlist: string
  entries: BanEntry[]
  disabled: boolean
  onChange: (banlist: string) => void
}

/** What each line bans. Lines that ban nothing come first. */
function Preview({ banlist, entries, disabled, onChange }: PreviewProps) {
  if (!entries.length) return null
  const unknown = entries.filter(({ cards }) => !cards.length)
  const known = entries.filter(({ cards }) => cards.length)
  const clear = unknown.filter(({ suggestions }) => suggestions.length === 1)
  const banned = new Set(known.flatMap(({ cards }) => cards.flatMap(({ ids }) => ids)))

  const replace = (changes: { entry: BanEntry; text: string }[]) =>
    onChange(
      // From the end, so that the places before stay right.
      [...changes]
        .sort((a, b) => b.entry.start - a.entry.start)
        .reduce(
          (text, { entry, text: next }) =>
            text.slice(0, entry.start) + next + text.slice(entry.end),
          banlist,
        ),
    )
  const button = (label: string, onClick: () => void) => (
    <button key={label} type="button" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )

  return (
    <section aria-label="What is banned">
      <p role="status">
        Found {known.length} of {entries.length} on the list. This bans{' '}
        {countLabel(banned.size, 'printing')}.
        {unknown.length > 0 && (
          <strong className="not-legal"> {unknown.length} not found, so they ban nothing.</strong>
        )}
      </p>
      {clear.length > 1 && (
        <p>
          {button(`Use all ${clear.length} clear suggestions`, () =>
            replace(clear.map((entry) => ({ entry, text: entry.suggestions[0]! }))),
          )}
        </p>
      )}
      <ul className="ban-entries">
        {unknown.map((entry) => (
          <li key={entry.start} aria-label={entry.text}>
            <div className="row">
              <strong>{entry.text}</strong>
              <span className="not-legal">
                Not found.{entry.suggestions.length > 0 && ' Did you mean:'}
              </span>
              {entry.suggestions.map((text) => button(text, () => replace([{ entry, text }])))}
            </div>
          </li>
        ))}
        {known.map((entry) => (
          <KnownEntry
            key={entry.start}
            entry={entry}
            button={button}
            onReplace={(text) => replace([{ entry, text }])}
            onAdd={(name) => onChange(`${banlist.trimEnd()}\n${name}`)}
          />
        ))}
      </ul>
    </section>
  )
}

interface KnownEntryProps {
  entry: BanEntry
  button: (label: string, onClick: () => void) => ReactNode
  onReplace: (text: string) => void
  onAdd: (name: string) => void
}

function KnownEntry({ entry, button, onReplace, onAdd }: KnownEntryProps) {
  const { text, cards, exLeft } = entry
  // The others change nothing, because Standard does not allow them either.
  const playable = cards.filter((card) => card.playable)
  return (
    <li aria-label={text}>
      <div className="row">
        <strong>{text}</strong>
        {playable.length === 0 && <span>Not legal in Standard either.</span>}
        {exLeft && (
          <>
            <span className="not-yet-legal">{exLeft} is still allowed.</span>
            {button(`Ban ${exLeft} too`, () => onAdd(exLeft))}
          </>
        )}
        {playable.length > 1 && <span>Bans {playable.length} different cards:</span>}
      </div>
      {playable.length > 1 && (
        <ul>
          {playable.map(({ moves, only }) => (
            <li key={moves.join()}>
              {moves.join(', ')}{' '}
              {only
                ? button(`Ban only ${only}`, () => onReplace(only))
                : '(cannot be banned alone, because another card has the same)'}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
