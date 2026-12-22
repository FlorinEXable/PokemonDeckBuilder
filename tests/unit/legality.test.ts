import { describe, expect, it } from 'vitest'
import { createLegalityChecker, type LegalityCard } from '../../src/core/legality'
import { getFormat } from '../../src/main/formats'
import type { Format } from '../../src/shared/legality'

const TODAY = '2026-12-22'
const SETS = [
  { id: 'old', releaseDate: '2024-01-01', legalFrom: null },
  // A Friday.
  { id: 'new', releaseDate: '2026-12-11', legalFrom: null },
  { id: 'midweek', releaseDate: '2026-12-16', legalFrom: null },
  { id: 'early', releaseDate: '2026-12-10', legalFrom: '2026-12-15' },
  { id: 'undated', releaseDate: null, legalFrom: null },
]
const standard = getFormat('standard')

const category = (changes: Partial<LegalityCard>) => changes.category ?? 'Pokemon'

function card(changes: Partial<LegalityCard> = {}): LegalityCard {
  return {
    id: 'old-1',
    setId: 'old',
    name: 'Pikachu',
    category: 'Pokemon',
    mark: 'H',
    energyType: null,
    gameText: category(changes) === 'Pokemon' ? '[60,"Basic","Thunder Shock"]' : null,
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

  it('does not take a different Pokémon with the same name for a reprint', () => {
    const legalPrinting = card({ id: 'old-2', gameText: '[70,"Basic","Thunder Shock"]' })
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

  it('waits until the second Friday after release', () => {
    const fresh = card({ setId: 'new' })
    expect(check(fresh, [], '2026-12-24')).toEqual({
      status: 'not-yet-legal',
      reason: 'Not tournament legal until 2026-12-25',
    })
    expect(check(fresh, [], '2026-12-25').status).toBe('legal')
    expect(check(card({ setId: 'midweek' })).reason).toContain('2026-12-25')
  })

  it('promises no date to a card that stays illegal', () => {
    for (const mark of ['G', null]) {
      expect(check(card({ setId: 'new', mark })).status).toBe('not-legal')
    }
  })

  it('judges a waiting card by the rules of its legal date', () => {
    const rotation: Format = {
      ...standard,
      periods: [...standard.periods, { from: '2026-12-25', marks: ['K'], banned: [] }],
    }
    expect(check(card({ setId: 'new', mark: 'K' }), [], TODAY, rotation).status).toBe(
      'not-yet-legal',
    )
    expect(check(card({ setId: 'new' }), [], TODAY, rotation).status).toBe('not-legal')
  })

  it('allows Basic Energy from the day its set is released', () => {
    const energy = card({ setId: 'new', category: 'Energy', energyType: 'Basic', mark: null })
    expect(check(energy, [], '2026-12-10').status).toBe('not-yet-legal')
    expect(check(energy, [], '2026-12-11').status).toBe('legal')
  })

  it('refuses every card of an excluded set, also as a reprint', () => {
    const format: Format = { ...standard, excludedSets: ['early'] }
    const legal = trainer({ id: 'old-2', mark: 'I' })
    const energy = card({ setId: 'early', category: 'Energy', energyType: 'Basic', mark: null })
    expect(check(trainer({ setId: 'early', mark: null }), [legal], TODAY, format).reason).toBe(
      'Cards from its set are not legal in Standard',
    )
    expect(check(energy, [], TODAY, format).status).toBe('not-legal')
    expect(check(trainer(), [{ ...legal, setId: 'early' }], TODAY, format).status).toBe('not-legal')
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

  it('covers Special Energy', () => {
    const energy = card({ name: 'Jet Energy', category: 'Energy', energyType: 'Special' })
    const old = { ...energy, mark: 'G' }
    expect(check(old, [{ ...energy, id: 'old-2' }]).status).toBe('legal')
    expect(check(old).status).toBe('not-legal')
  })

  it('covers a Pokémon when everything on it is the same', () => {
    const same = card({ id: 'old-2', gameText: '[60, "Basic", "Thunder Shock."]' })
    expect(check(card({ mark: 'G' }), [same]).status).toBe('legal')
    const unknown = card({ mark: 'G', gameText: null })
    expect(check(unknown, [card({ id: 'old-2', gameText: null })]).status).toBe('not-legal')
  })

  it('allows a new printing of a legal card from its release', () => {
    const fresh = trainer({ id: 'new-1', setId: 'new', mark: 'J' })
    expect(check(fresh, [reprint], '2026-12-11').status).toBe('legal')
    expect(check(fresh, [reprint], '2026-12-10').reason).toContain('until 2026-12-11')
    // Without a legal printing it is a new card, and has to wait.
    expect(check(fresh, [trainer()], '2026-12-11').reason).toContain('until 2026-12-25')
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
