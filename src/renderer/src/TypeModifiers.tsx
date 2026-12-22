import type { TypeModifier } from '../../shared/cards'
import { EnergyIcon } from './CardText'

/** The Weakness or Resistance of a card. */
export function TypeModifiers({ values }: { values: TypeModifier[] }) {
  if (!values.length) return 'None'
  return values.map(({ type, value }) => (
    <span key={type} className="modifier">
      <EnergyIcon type={type} /> {value}
    </span>
  ))
}
