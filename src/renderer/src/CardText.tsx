import { ENERGY_CODES } from '../../core/cards/normalize'

const TYPES = new Map(Object.entries(ENERGY_CODES).map(([type, code]) => [code, type]))

export function EnergyIcon({ type }: { type: string }) {
  return (
    <span className={`energy ${type.toLowerCase()}`} role="img" aria-label={type} title={type}>
      {ENERGY_CODES[type] ?? '?'}
    </span>
  )
}

/** Card text, with codes such as {R} shown as Energy icons. */
export function CardText({ text }: { text: string }) {
  return (
    <p className="card-text">
      {text.split(/(\{\w\})/).map((part, index) => {
        const type = /^\{\w\}$/.test(part) && TYPES.get(part[1]!)
        return type ? <EnergyIcon key={index} type={type} /> : part
      })}
    </p>
  )
}
