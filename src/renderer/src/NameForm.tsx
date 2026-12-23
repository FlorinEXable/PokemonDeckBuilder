import { useState, type FormEvent } from 'react'
import { MAX_DECK_NAME } from '../../shared/decks'

interface Props {
  label: string
  button: string
  start?: string
  /** Returns whether the name was saved. If not, the typed name stays. */
  onSave: (name: string) => Promise<boolean>
  onCancel?: () => void
}

/** Asks for the name of a deck, a version or a board. */
export function NameForm({ label, button, start = '', onSave, onCancel }: Props) {
  const [name, setName] = useState(start)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    if (await onSave(name)) setName(start)
    setSaving(false)
  }

  return (
    <form className="row" onSubmit={(event) => void submit(event)}>
      <input
        type="text"
        aria-label={label}
        placeholder={label}
        value={name}
        maxLength={MAX_DECK_NAME}
        autoFocus={!!onCancel}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onCancel?.()}
      />
      <button type="submit" disabled={saving || !name.trim()}>
        {button}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  )
}
