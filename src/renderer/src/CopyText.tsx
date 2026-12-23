import { useRef, useState, type ReactNode } from 'react'

interface Props {
  /** Names the text field. */
  label: string
  text: string
  rows?: number
  /** Shown between the button and the text. */
  children?: ReactNode
}

/** Text to paste in another program, with a button that copies it. */
export function CopyText({ label, text, rows = 20, children }: Props) {
  const [error, setError] = useState<string>()
  /** The text that is on the clipboard. */
  const [copied, setCopied] = useState<string>()
  const field = useRef<HTMLTextAreaElement>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setError(undefined)
    } catch {
      field.current?.select()
      setError('The text could not be copied. It is selected, so press Ctrl+C.')
    }
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={() => void copy()}>
        Copy text
      </button>{' '}
      <span role="status">{copied === text && 'Copied.'}</span>
      {children}
      <textarea ref={field} aria-label={label} readOnly rows={rows} value={text} />
    </>
  )
}
