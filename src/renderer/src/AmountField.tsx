import { useId } from 'react'
import { parseAmount } from '../../core/damage'

interface AmountFieldProps {
  label: string
  value: string
  /** The amount must be a multiple of this. */
  step?: number
  /** Whether it can be below 0. */
  signed?: boolean
  /** Shown while the field is empty. */
  placeholder?: string
  onChange: (value: string) => void
}

/** Keeps what is typed, and says when it cannot be read. */
export function AmountField({
  label,
  value,
  step,
  signed,
  placeholder,
  onChange,
}: AmountFieldProps) {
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
          placeholder={placeholder}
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

export function Check({ label, checked, onChange }: CheckProps) {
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
