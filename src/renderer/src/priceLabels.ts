import type { PriceTotal, PriceVersion } from '../../shared/prices'
import { capitalize, countLabel, formatDate } from './labels'

const EUROS = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' })
export const formatCents = (cents: number) => EUROS.format(cents / 100)

export const NO_PRICES = 'No prices yet. Download them on the Card data screen.'

/** Such as "€12.30 + 2 cards without a price". */
export function formatTotal({ cents, priced, unknown }: PriceTotal): string {
  if (!unknown) return formatCents(cents)
  if (!priced) return 'Unknown'
  return `${formatCents(cents)} + ${countLabel(unknown, 'card')} without a price`
}

/** Names the cards behind formatTotal. Undefined when all have a price. */
export const describeUnknown = ({ unknownNames }: PriceTotal) =>
  unknownNames.length ? `No price: ${unknownNames.join(', ')}` : undefined

export function formatDates(dates: PriceTotal['dates']): string {
  if (!dates) return 'No price is known'
  const { from, to } = dates
  const days = from === to ? formatDate(from) : `${formatDate(from)} to ${formatDate(to)}`
  return `Cardmarket price trend, ${days}`
}

/** The dates of several totals together. */
export function joinDates(...all: PriceTotal['dates'][]): PriceTotal['dates'] {
  const known = all.filter((dates) => dates !== null)
  if (!known.length) return null
  return {
    from: known.map(({ from }) => from).sort()[0]!,
    to: known
      .map(({ to }) => to)
      .sort()
      .at(-1)!,
  }
}

const FOILS: Readonly<Record<string, string>> = {
  pokeball: 'Poké Ball',
  masterball: 'Master Ball',
  duskball: 'Dusk Ball',
  loveball: 'Love Ball',
  friendball: 'Friend Ball',
  quickball: 'Quick Ball',
}
const words = (text: string) => capitalize(text.replaceAll('-', ' '))

/** Such as "Master Ball" or "Cosmos, stamped Set Logo". */
export function versionLabel({ foil, stamp }: PriceVersion): string {
  const foilName = foil && (FOILS[foil] ?? words(foil))
  const stamps = stamp && `stamped ${stamp.split(' ').map(words).join(' and ')}`
  return [foilName, foilName ? stamps : capitalizeFirst(stamps)].filter(Boolean).join(', ')
}
const capitalizeFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
