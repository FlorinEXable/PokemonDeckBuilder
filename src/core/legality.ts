import type { Card, CardSet } from '../shared/cards'
import type { Format, FormatPeriod, Legality } from '../shared/legality'
import { nameKey } from './cards/normalize'

export type LegalityCard = Pick<
  Card,
  'id' | 'setId' | 'name' | 'category' | 'mark' | 'energyType'
> & {
  /** Everything printed on a Pokémon that matters in play. Null for other cards. */
  gameText: string | null
}
export type LegalitySet = Pick<CardSet, 'id' | 'releaseDate' | 'legalFrom'>

/**
 * Prepares the rules of a format on a date (YYYY-MM-DD). `cards` must hold every known printing,
 * because a card can be legal through another printing.
 */
export function createLegalityChecker(
  format: Format,
  date: string,
  cards: readonly LegalityCard[],
  sets: readonly LegalitySet[],
): (card: LegalityCard) => Legality {
  const period = periodOn(format, date)
  if (!period) {
    return () => notLegal(`The app has no ${format.name} rules for ${date}`)
  }
  const marks = new Set(period.marks)
  const banned = new Set([...period.banned, ...(format.bannedCards ?? [])])
  const excluded = new Set(format.excludedSets)
  const setById = new Map(sets.map((set) => [set.id, set]))
  /** When new cards of a set become legal. */
  const setDates = new Map(sets.map((set) => [set.id, setLegalFrom(set, format)]))

  const isRefused = (card: LegalityCard) => banned.has(card.id) || excluded.has(card.setId)
  const hasLegalMark = (card: LegalityCard) => card.mark !== null && marks.has(card.mark)
  const isSetLegal = (card: LegalityCard) => {
    const from = setDates.get(card.setId)
    return !!from && from <= date
  }
  /** Cards that are legal by their own mark. Their other printings are legal through them. */
  const playable = new Set(
    cards
      .filter((card) => hasLegalMark(card) && isSetLegal(card) && !isRefused(card))
      .map(sameCardKey),
  )
  const isReprint = (card: LegalityCard) =>
    format.reprintsLegal && playable.has(sameCardKey(card)) && !(isPokemon(card) && !card.gameText)
  const isBasicEnergy = (card: LegalityCard) =>
    format.basicEnergyAlwaysLegal && card.energyType === 'Basic'

  /** A new printing of a card that is already legal can be played from its release. */
  const legalFrom = (card: LegalityCard) => {
    const release = setById.get(card.setId)?.releaseDate
    const known = isBasicEnergy(card) || isReprint(card)
    return (known && release) || setDates.get(card.setId)
  }

  /** Rules on a later date, for cards that have to wait. */
  const later = new Map<string, (card: LegalityCard) => Legality>()
  const checkOn = (day: string, card: LegalityCard) => {
    const check = later.get(day) ?? createLegalityChecker(format, day, cards, sets)
    later.set(day, check)
    return check(card)
  }

  return (card) => {
    if (banned.has(card.id)) return notLegal(`Banned in ${format.name}`)
    if (excluded.has(card.setId)) {
      return notLegal(`Cards from its set are not legal in ${format.name}`)
    }
    const from = legalFrom(card)
    if (!from) return notLegal('The release date of its set is unknown')
    if (from > date) {
      // Waiting only helps a card that the other rules will allow.
      const then = checkOn(from, card)
      if (then.status !== 'legal') return then
      return { status: 'not-yet-legal', reason: `Not tournament legal until ${from}` }
    }
    if (isBasicEnergy(card)) return legal('Basic Energy is always legal')
    if (hasLegalMark(card)) return legal(`Regulation mark ${card.mark} is legal`)
    if (isReprint(card)) {
      return legal('Legal as a reprint: another printing has a legal regulation mark')
    }
    return notLegal(
      card.mark ? `Regulation mark ${card.mark} is not legal` : 'It has no regulation mark',
    )
  }
}

/**
 * The ids of printings that a format refuses, whatever their other printings: banned ones, and those
 * from sets that are not legal in it.
 */
export function findRefused(
  format: Format,
  date: string,
  cards: readonly LegalityCard[],
): Set<string> {
  const banned = new Set(periodOn(format, date)?.banned)
  const excluded = new Set(format.excludedSets)
  return new Set(
    cards.filter((card) => banned.has(card.id) || excluded.has(card.setId)).map(({ id }) => id),
  )
}

/** The rules in force on a date. */
export function periodOn(format: Pick<Format, 'periods'>, date: string): FormatPeriod | undefined {
  return format.periods
    .filter(({ from }) => from <= date)
    .reduce<FormatPeriod | undefined>(
      (latest, next) => (latest && latest.from > next.from ? latest : next),
      undefined,
    )
}

const isPokemon = (card: LegalityCard) => card.category === 'Pokemon'

/**
 * Equal for printings of the same card. The name is enough for Trainers and Energy, but different
 * Pokémon share names. Differences in spaces and punctuation do not matter.
 */
export function sameCardKey(card: LegalityCard): string {
  const text = isPokemon(card) ? (card.gameText ?? '') : ''
  const plain = text.normalize('NFKD').replace(/[\p{M}\s.,:;'’"“”-]/gu, '')
  return [card.category, nameKey(card.name), plain.toLowerCase()].join('|')
}

function setLegalFrom(set: LegalitySet, format: Format): string | null {
  if (set.legalFrom) return set.legalFrom
  return set.releaseDate && fridayAfter(set.releaseDate, format.setLegalFriday)
}

/** The first, second or later Friday after a date, not counting the date itself. */
function fridayAfter(date: string, count: number): string {
  const FRIDAY = 5
  const result = new Date(`${date}T00:00:00Z`)
  const toFirst = (FRIDAY - result.getUTCDay() + 7) % 7 || 7
  result.setUTCDate(result.getUTCDate() + toFirst + 7 * (count - 1))
  return result.toISOString().slice(0, 10)
}

const legal = (reason: string): Legality => ({ status: 'legal', reason })
const notLegal = (reason: string): Legality => ({ status: 'not-legal', reason })
