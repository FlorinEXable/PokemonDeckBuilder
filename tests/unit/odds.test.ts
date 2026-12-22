import { describe, expect, it } from 'vitest'
import {
  chanceByTurn,
  chanceInCards,
  formatChance,
  getDeckOdds,
  HAND_SIZE,
  handChances,
  mulliganChance,
  PRIZES,
  prizeChances,
} from '../../src/core/odds'
import type { DeckCard } from '../../src/shared/decks'

let next = 1
const card = (name: string, count: number, changes: Partial<DeckCard> = {}): DeckCard => ({
  id: `tst-${next}`,
  name,
  kind: 'Item',
  setName: 'Test set',
  setCode: 'TST',
  number: String(next++),
  mark: 'H',
  legality: { status: 'legal', reason: 'Regulation mark H is legal' },
  stage: null,
  tags: [],
  evolvesFrom: [],
  attackTypes: [],
  canStart: false,
  hasOtherPrintings: false,
  count,
  missing: false,
  ...changes,
})
const pokemon = (name: string, count: number, stage: string | null = 'Basic') =>
  card(name, count, { kind: 'Pokemon', stage })
const energy = (count: number) => card('Basic Fire Energy', count, { kind: 'Basic Energy' })
const missing = (name: string, count: number) => card(name, count, { kind: '', missing: true })

function oddsOf(...cards: DeckCard[]) {
  const odds = getDeckOdds(cards)
  if (!odds.known) throw new Error(odds.problems.join(' '))
  return odds
}

describe('known odds', () => {
  it('gives a 25.9% mulligan chance with 10 Basic Pokémon', () => {
    expect(formatChance(mulliganChance(10))).toBe('25.9%')
    expect(oddsOf(pokemon('Pikachu', 4), pokemon('Eevee', 6), energy(50))).toMatchObject({
      basics: 10,
      starters: 10,
      mulligan: mulliganChance(10),
    })
  })

  it('gives a 39.9% chance of at least one of 4 copies in 7 cards', () => {
    expect(formatChance(chanceInCards(4, HAND_SIZE))).toBe('39.9%')
  })

  it('takes into account that a hand without a Basic Pokémon is not kept', () => {
    // The only Basic Pokémon must be in the hand that is kept, and so never in the Prizes.
    const only = { copies: 4, starters: 4 }
    expect(handChances(only, 4)[0]).toBe(0)
    expect(chanceByTurn(only, 4, 0)).toBe(1)
    const single = { copies: 1, starters: 1 }
    expect(prizeChances(single, 1)[0]).toBeCloseTo(1, 12)
    expect(prizeChances(single, 1)[1]).toBe(0)

    // Of 10 Basic Pokémon, 4 copies: P(a copy in 7 cards) / P(a Basic Pokémon in 7 cards).
    expect(chanceByTurn({ copies: 4, starters: 4 }, 10, 0)).toBeCloseTo(
      chanceInCards(4, 7) / chanceInCards(10, 7),
      12,
    )
    // The Basic Pokémon takes the place of another card.
    expect(chanceByTurn({ copies: 4, starters: 0 }, 10, 0)).toBeLessThan(chanceInCards(4, 7))
  })

  it('matches plain draws when every other card is a Basic Pokémon', () => {
    // No hand of 7 can be without one, so there are no mulligans.
    const item = { copies: 4, starters: 0 }
    expect(mulliganChance(56)).toBe(0)
    for (const turn of [0, 1, 5]) {
      expect(chanceByTurn(item, 56, turn)).toBeCloseTo(chanceInCards(4, 7 + turn), 12)
    }
    expect(1 - prizeChances(item, 56)[0]!).toBeCloseTo(chanceInCards(4, PRIZES), 12)
  })
})

describe('odds of a deck', () => {
  it('counts copies by name across printings', () => {
    const { names } = oddsOf(
      pokemon('Pikachu', 1),
      pokemon('Pikachu', 2),
      pokemon('Pikachu ex', 1),
      card('Poké Ball', 4),
      energy(30),
      energy(22),
    )
    expect(names.map(({ name, copies, starters }) => [name, copies, starters])).toEqual([
      ['Pikachu', 3, 3],
      ['Pikachu ex', 1, 1],
      ['Poké Ball', 4, 0],
      ['Basic Fire Energy', 52, 0],
    ])
  })

  it('counts only Basic Pokémon as such, not Fossil Items or evolved Pokémon', () => {
    const fossil = card('Antique Helix Fossil', 4)
    const evolved = pokemon('Raichu', 4, 'Stage 1')
    expect(oddsOf(pokemon('Pikachu', 1), fossil, evolved, energy(51)).basics).toBe(1)
    expect(getDeckOdds([fossil, evolved, energy(52)])).toEqual({
      known: false,
      problems: ['The deck has no Basic Pokémon, and every deck needs one.'],
    })
  })

  it('keeps a hand with a Pokémon whose Ability lets it start', () => {
    const cinderace = card('Cinderace', 4, { kind: 'Pokemon', stage: 'Stage 2', canStart: true })
    const odds = oddsOf(pokemon('Scorbunny', 4), cinderace, energy(52))
    expect(odds).toMatchObject({ basics: 4, starters: 8 })
    expect(formatChance(odds.mulligan)).toBe('34.6%')
    expect(odds.names[0]).toMatchObject({ name: 'Cinderace', copies: 4, starters: 4 })
    // It does not replace the Basic Pokémon that every deck needs.
    expect(getDeckOdds([cinderace, energy(56)])).toEqual({
      known: false,
      problems: ['The deck has no Basic Pokémon, and every deck needs one.'],
    })
  })

  it('keeps a hand with Snorlax Doll, which is not the Basic Pokémon a deck needs', () => {
    const doll = card('Snorlax Doll', 4, { canStart: true })
    expect(oddsOf(pokemon('Snorlax', 4), doll, energy(52))).toMatchObject({
      basics: 4,
      starters: 8,
    })
    expect(getDeckOdds([doll, energy(56)]).known).toBe(false)
  })

  it('knows a Basic Energy that left the card data by its name', () => {
    const { names } = oddsOf(pokemon('Pikachu', 4), missing('Basic Fire Energy', 56))
    expect(names[1]).toMatchObject({ kind: 'Basic Energy', copies: 56, starters: 0 })
  })

  it('gives reasons instead of odds when they would be wrong', () => {
    const pikachu = pokemon('Pikachu', 4)
    const problems = (...cards: DeckCard[]) => {
      const odds = getDeckOdds(cards)
      if (odds.known) return []
      // Nothing that could be shown by mistake.
      expect(Object.keys(odds).sort()).toEqual(['known', 'problems'])
      return odds.problems
    }
    expect(problems(pikachu, energy(55))).toEqual(['The deck has 59 of 60 cards.'])
    expect(problems(pikachu, energy(57))).toEqual(['The deck has 61 of 60 cards.'])
    expect(problems()).toEqual([
      'The deck has 0 of 60 cards.',
      'The deck has no Basic Pokémon, and every deck needs one.',
    ])
    const unknown = 'Not in the card data, so the app cannot tell whether they are Basic Pokémon:'
    expect(problems(pikachu, missing('Mew', 2), missing('Mew', 1), energy(53))).toEqual([
      `${unknown} Mew.`,
    ])
    // The missing card could be the Basic Pokémon.
    expect(problems(missing('Mew', 1), energy(59))).toEqual([`${unknown} Mew.`])
    expect(problems(pikachu, pokemon('Odd', 1, null), energy(55))).toEqual([
      'The card data does not give the stage of these Pokémon: Odd.',
    ])
    expect(problems(pikachu, energy(56))).toEqual([])
  })

  it('never rounds to certain or impossible', () => {
    expect([0, 1e-8, 0.0009, 0.001, 0.5, 0.999, 0.9996, 1 - 1e-8, 1].map(formatChance)).toEqual([
      '0%',
      '< 0.1%',
      '< 0.1%',
      '0.1%',
      '50.0%',
      '99.9%',
      '> 99.9%',
      '> 99.9%',
      '100%',
    ])
  })
})

describe('simulation', () => {
  const GAMES = 100_000
  const TURNS = 10

  /** Always gives the same numbers for a seed (mulberry32), so this test cannot fail at random. */
  function createRandom(seed: number): () => number {
    let state = seed
    return () => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
    }
  }

  /** Plays the setup of GAME_RULES.md section 5 with real shuffles. */
  function simulate(card: { copies: number; starters: number }, deckStarters: number) {
    const random = createRandom(20261222)
    const deck = Array.from({ length: 60 }, (_, index) => ({
      copy: index < card.copies,
      basic:
        index < card.starters ||
        (index >= card.copies && index < card.copies + deckStarters - card.starters),
    }))
    const shuffle = () => {
      for (let last = deck.length - 1; last > 0; last--) {
        const other = Math.floor(random() * (last + 1))
        ;[deck[last], deck[other]] = [deck[other]!, deck[last]!]
      }
    }
    const copiesIn = (from: number, to: number) =>
      deck.slice(from, to).filter(({ copy }) => copy).length

    let hands = 0
    const byTurn = Array.from({ length: TURNS + 1 }, () => 0)
    const prized = Array.from({ length: PRIZES + 1 }, () => 0)
    for (let game = 0; game < GAMES; game++) {
      do {
        shuffle()
        hands++
      } while (!deck.slice(0, 7).some(({ basic }) => basic))
      prized[copiesIn(7, 13)]!++
      const inHand = copiesIn(0, 7) > 0
      for (let turn = 0; turn <= TURNS; turn++) {
        if (inHand || copiesIn(13, 13 + turn) > 0) byTurn[turn]!++
      }
    }
    return {
      mulligan: (hands - GAMES) / hands,
      byTurn: byTurn.map((games) => games / GAMES),
      prized: prized.map((games) => games / GAMES),
    }
  }

  it.each([
    ['4 of 10 Basic Pokémon', { copies: 4, starters: 4 }, 10],
    ['an Item beside 10 Basic Pokémon', { copies: 4, starters: 0 }, 10],
    ['the only Basic Pokémon', { copies: 2, starters: 2 }, 2],
    ['a single card beside few Basic Pokémon', { copies: 1, starters: 0 }, 3],
    ['many Basic Energy', { copies: 20, starters: 0 }, 8],
    ['a name with Basic and evolved cards', { copies: 4, starters: 2 }, 6],
  ])('agrees for %s', (_name, card, deckStarters) => {
    const result = simulate(card, deckStarters)
    // More than 5 standard errors at the most uncertain chance, 50%.
    const close = (simulated: number, calculated: number) =>
      expect(Math.abs(simulated - calculated)).toBeLessThan(0.008)

    close(result.mulligan, mulliganChance(deckStarters))
    for (const [turn, simulated] of result.byTurn.entries()) {
      close(simulated, chanceByTurn(card, deckStarters, turn))
    }
    const prized = prizeChances(card, deckStarters)
    for (const [copies, simulated] of result.prized.entries()) close(simulated, prized[copies] ?? 0)
    expect(prized.reduce((total, chance) => total + chance, 0)).toBeCloseTo(1, 12)
    expect(handChances(card, deckStarters).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12)
  })
})
