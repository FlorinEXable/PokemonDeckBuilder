import type { Card, CardSet } from '../shared/cards'
import type { Format, Legality } from '../shared/legality'
import { nameKey } from './cards/normalize'

export type LegalityCard = Pick<Card, 'id' | 'setId' | 'name' | 'category' | 'mark' | 'energyType'>
export type LegalitySet = Pick<CardSet, 'id' | 'releaseDate' | 'legalFrom'>

/**
 * Prepares the rules of a format on a date (YYYY-MM-DD). `cards` must hold every known printing,
 * because an old Trainer can be legal through a newer one.
 */
export function createLegalityChecker(
  format: Format,
  date: string,
  cards: readonly LegalityCard[],
  sets: readonly LegalitySet[],
): (card: LegalityCard) => Legality {
  const period = format.periods
    .filter(({ from }) => from <= date)
    .reduce<Format['periods'][number] | undefined>(
      (latest, next) => (latest && latest.from > next.from ? latest : next),
      undefined,
    )
  if (!period) {
    return () => notLegal(`The app has no ${format.name} rules for ${date}`)
  }
  const marks = new Set(period.marks)
  const banned = new Set(period.banned)
  const legalFrom = new Map(sets.map((set) => [set.id, setLegalFrom(set, format)]))

  /** Rules 1 and 2: they stop a printing whatever its mark is. */
  const blocked = (card: LegalityCard): Legality | null => {
    if (banned.has(card.id)) return notLegal(`Banned in ${format.name}`)
    const from = legalFrom.get(card.setId)
    if (!from) return notLegal('The release date of its set is unknown')
    if (from <= date) return null
    return { status: 'not-yet-legal', reason: `Its set is not tournament legal until ${from}` }
  }
  const hasLegalMark = (card: LegalityCard) => card.mark !== null && marks.has(card.mark)
  const reprintKey = (card: LegalityCard) => `${card.category}|${nameKey(card.name)}`
  const reprints = new Set(
    cards.filter((card) => hasLegalMark(card) && !blocked(card)).map(reprintKey),
  )

  return (card) => {
    const block = blocked(card)
    if (block) return block
    if (format.basicEnergyAlwaysLegal && card.energyType === 'Basic') {
      return legal('Basic Energy is always legal')
    }
    if (hasLegalMark(card)) return legal(`Regulation mark ${card.mark} is legal`)

    const ownMark = card.mark
      ? `Regulation mark ${card.mark} is not legal`
      : 'It has no regulation mark'
    if (format.trainerReprintsLegal && reprints.has(reprintKey(card))) {
      if (card.category === 'Trainer') {
        return legal('Legal as a reprint: another printing has a legal regulation mark')
      }
      // Whether the reprint rule covers Special Energy is unconfirmed.
      if (card.category === 'Energy') {
        return notLegal(
          `${ownMark}. Another printing is legal, but it is unconfirmed whether that also ` +
            'allows this one',
        )
      }
    }
    return notLegal(ownMark)
  }
}

function setLegalFrom(set: LegalitySet, format: Format): string | null {
  if (set.legalFrom) return set.legalFrom
  return set.releaseDate && addDays(set.releaseDate, format.setLegalDelayDays)
}

function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`)
  result.setUTCDate(result.getUTCDate() + days)
  return result.toISOString().slice(0, 10)
}

const legal = (reason: string): Legality => ({ status: 'legal', reason })
const notLegal = (reason: string): Legality => ({ status: 'not-legal', reason })
