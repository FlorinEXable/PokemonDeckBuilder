import { describe, expect, it } from 'vitest'
import { createLegalityChecker, type LegalityCard } from '../../src/core/legality'
import { getFormat } from '../../src/main/formats'
import type { Format } from '../../src/shared/legality'

const TODAY = '2026-12-22'
const SETS = [
  { id: 'old', releaseDate: '2024-01-01', legalFrom: null },
  { id: 'new', releaseDate: '2026-12-10', legalFrom: null },
  { id: 'early', releaseDate: '2026-12-10', legalFrom: '2026-12-15' },
  { id: 'undated', releaseDate: null, legalFrom: null },
]
const standard = getFormat('standard')

function card(changes: Partial<LegalityCard> = {}): LegalityCard {
  return {
    id: 'old-1',
    setId: 'old',
    name: 'Pikachu',
    category: 'Pokemon',
    mark: 'H',
    energyType: null,
    ...changes,
  }
}

const trainer = (changes: Partial<LegalityCard> = {}) =>
  card({ name: 'Rare Candy', category: 'Trainer', mark: 'G', ...changes })

function check(
  subject: LegalityCard,
  others: LegalityCard[] = [],
  date = TODAY,
  format = standard,
) {
  return createLegalityChecker(format, date, [subject, ...others], SETS)(subject)
}

const banning = (...banned: string[]): Format => ({
  ...standard,
  periods: standard.periods.map((period) => ({ ...period, banned })),
})

describe('Standard legality', () => {
  it.each(['H', 'I', 'J'])('allows mark %s', (mark) => {
    expect(check(card({ mark })).status).toBe('legal')
  })

  it.each(['G', 'K', null])('refuses mark %s', (mark) => {
    expect(check(card({ mark })).status).toBe('not-legal')
  })

  it('judges each printing of a Pokémon by its own mark', () => {
    const legalPrinting = card({ id: 'old-2' })
    expect(check(card({ mark: 'G' }), [legalPrinting])).toEqual({
      status: 'not-legal',
      reason: 'Regulation mark G is not legal',
    })
  })

  it('allows Basic Energy without a mark', () => {
    const energy = card({ category: 'Energy', energyType: 'Basic', mark: null })
    expect(check(energy).status).toBe('legal')
  })

  it('refuses a banned printing but not its other printings', () => {
    const other = card({ id: 'old-2' })
    expect(check(card(), [other], TODAY, banning('old-1')).reason).toBe('Banned in Standard')
    expect(check(other, [card()], TODAY, banning('old-1')).status).toBe('legal')
  })

  it('waits 14 days after release, to the day', () => {
    const fresh = card({ setId: 'new' })
    expect(check(fresh, [], '2026-12-23')).toEqual({
      status: 'not-yet-legal',
      reason: 'Its set is not tournament legal until 2026-12-24',
    })
    expect(check(fresh, [], '2026-12-24').status).toBe('legal')
  })

  it("prefers a set's own legal date", () => {
    expect(check(card({ setId: 'early' }), [], '2026-12-14').status).toBe('not-yet-legal')
    expect(check(card({ setId: 'early' }), [], '2026-12-15').status).toBe('legal')
  })

  it('never assumes that an undated set is legal', () => {
    expect(check(card({ setId: 'undated' })).status).toBe('not-legal')
  })
})

describe('reprints', () => {
  const reprint = trainer({ id: 'old-2', mark: 'I' })

  it('allows an older Trainer when another printing is legal', () => {
    expect(check(trainer(), [reprint])).toMatchObject({
      status: 'legal',
      reason: expect.stringContaining('reprint'),
    })
    expect(check(trainer({ mark: null }), [reprint]).status).toBe('legal')
    expect(check(trainer()).status).toBe('not-legal')
  })

  it('ignores a reprint that is banned or not legal yet', () => {
    expect(check(trainer(), [{ ...reprint, setId: 'new' }]).status).toBe('not-legal')
    expect(check(trainer(), [reprint], TODAY, banning('old-2')).status).toBe('not-legal')
  })

  it('does not take a Pokémon with the same name for a reprint', () => {
    expect(check(trainer(), [card({ id: 'old-3', name: 'Rare Candy' })]).status).toBe('not-legal')
  })

  it('leaves Special Energy out, but says that the rule is unconfirmed', () => {
    const energy = card({ name: 'Jet Energy', category: 'Energy', energyType: 'Special' })
    const result = check({ ...energy, mark: 'G' }, [{ ...energy, id: 'old-2' }])
    expect(result.status).toBe('not-legal')
    expect(result.reason).toContain('unconfirmed')
  })
})

describe('rotation', () => {
  const [now] = standard.periods
  const rotated: Format = {
    ...standard,
    // Out of order on purpose.
    periods: [{ from: '2027-04-09', marks: ['I', 'J'], banned: [] }, now!],
  }

  it('uses the period of the date', () => {
    expect(check(card(), [], '2027-04-08', rotated).status).toBe('legal')
    expect(check(card(), [], '2027-04-09', rotated).status).toBe('not-legal')
  })

  it('has no answer before its first period', () => {
    expect(check(card(), [], '2026-04-09').reason).toBe(
      'The app has no Standard rules for 2026-04-09',
    )
  })
})
