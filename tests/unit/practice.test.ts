import { describe, expect, it } from 'vitest'
import {
  chanceByTurn,
  getDeckOdds,
  handChances,
  isBasicPokemon,
  prizeChances,
} from '../../src/core/odds'
import {
  drawAgain,
  drawForTurn,
  keepHand,
  sameCards,
  shuffle,
  startPractice,
  type PracticeGame,
} from '../../src/core/practice'
import type { DeckCard } from '../../src/shared/decks'
import { card, createRandom, energy, missing, pokemon } from '../samples/practiceDecks'

const SEED = 20261223
const cinderace = (count: number) =>
  card('Cinderace', count, { kind: 'Pokemon', stage: 'Stage 2', canStart: true })

/** Starts new games until one is in this phase. */
function findGame(deck: DeckCard[], phase: PracticeGame['phase'], random = createRandom(SEED)) {
  for (let game = 0; game < 1000; game++) {
    const started = startPractice(deck, random)
    if (started.phase === phase) return started
  }
  throw new Error(`No game in phase ${phase}`)
}

const allCards = ({ openingHand, prizes, drawn, left }: PracticeGame) => [
  ...openingHand,
  ...prizes,
  ...drawn,
  ...left,
]

/** Every copy of the deck must be somewhere, once. */
function expectWholeDeck(game: PracticeGame, deck: DeckCard[]) {
  const cards = allCards(game)
  expect(new Set(cards.map(({ key }) => key)).size).toBe(60)
  for (const { id, count } of deck) {
    expect(cards.filter((copy) => copy.card.id === id)).toHaveLength(count)
  }
}

describe('practice game', () => {
  it('sets aside 6 Prizes at once when the hand has a Basic Pokémon', () => {
    const deck = [pokemon('Pikachu', 10), energy(50)]
    const game = findGame(deck, 'playing')
    expect(game.openingHand.some(({ card }) => isBasicPokemon(card))).toBe(true)
    expect([game.openingHand, game.prizes, game.left, game.drawn].map((c) => c.length)).toEqual([
      7, 6, 47, 0,
    ])
    expectWholeDeck(game, deck)
    // Such a hand must be kept.
    expect(drawAgain(game, createRandom(1))).toBe(game)
  })

  it('counts a hand that cannot start as a mulligan and draws it again', () => {
    const deck = [pokemon('Pikachu', 1), energy(59)]
    const random = createRandom(SEED)
    let game = findGame(deck, 'mulligan', random)
    let shown = 1
    while (game.phase === 'mulligan') {
      expect(game.mulligans).toBe(shown)
      expect(game.prizes).toEqual([])
      expect(game.left).toHaveLength(53)
      expectWholeDeck(game, deck)
      expect(keepHand(game)).toBe(game)
      expect(drawForTurn(game)).toBe(game)
      game = drawAgain(game, random)
      if (game.phase === 'mulligan') shown++
    }
    expect(game).toMatchObject({ phase: 'playing', mulligans: shown })
  })

  it.each([
    ['Cinderace', cinderace(20)],
    ['Snorlax Doll', card('Snorlax Doll', 20, { canStart: true })],
  ])('lets the player keep a hand that can only start with %s, or not', (_name, starter) => {
    const deck = [pokemon('Scorbunny', 1), starter, energy(39)]
    const game = findGame(deck, 'choice')
    expect(game).toMatchObject({ mulligans: 0, prizes: [] })
    expect(drawForTurn(game)).toBe(game)

    const kept = keepHand(game)
    expect(kept).toMatchObject({ phase: 'playing', mulligans: 0, openingHand: game.openingHand })
    expect(kept.prizes).toHaveLength(6)
    expectWholeDeck(kept, deck)

    const again = drawAgain(game, createRandom(2))
    expect(again.mulligans).toBe(again.phase === 'mulligan' ? 2 : 1)
    expectWholeDeck(again, deck)
  })

  it('keeps every hand with a Basic Pokémon, also when it has Cinderace', () => {
    const deck = [pokemon('Scorbunny', 10), cinderace(20), energy(30)]
    const random = createRandom(SEED)
    let both = 0
    for (let round = 0; round < 1000; round++) {
      const { openingHand, phase } = startPractice(deck, random)
      const hasBasic = openingHand.some(({ card }) => isBasicPokemon(card))
      expect(phase === 'playing').toBe(hasBasic)
      if (hasBasic && openingHand.some(({ card }) => card.canStart)) both++
    }
    expect(both).toBeGreaterThan(0)
  })

  it('draws one card each turn until the deck is empty', () => {
    const deck = [pokemon('Pikachu', 20), energy(40)]
    const start = findGame(deck, 'playing')
    let game = start
    for (let turn = 1; turn <= 47; turn++) {
      const next = game.left[0]
      game = drawForTurn(game)
      expect(game.drawn).toHaveLength(turn)
      expect(game.drawn.at(-1)).toBe(next)
      expect(game.left).toHaveLength(47 - turn)
    }
    expectWholeDeck(game, deck)
    expect(drawForTurn(game)).toBe(game)
    // The earlier game is unchanged.
    expect(start.left).toHaveLength(47)
  })

  it('refuses the decks that have no odds, for the same reasons', () => {
    for (const deck of [
      [pokemon('Pikachu', 4), energy(55)],
      [cinderace(4), energy(56)],
      [pokemon('Pikachu', 4), missing('Mew', 1), energy(55)],
      [pokemon('Pikachu', 4), pokemon('Odd', 1, null), energy(55)],
    ]) {
      const odds = getDeckOdds(deck)
      if (odds.known) throw new Error('This deck should have no odds.')
      expect(() => startPractice(deck, createRandom(SEED))).toThrow(odds.problems.join(' '))
    }
  })

  it('notices changed cards, but not another order', () => {
    const [a, b] = [pokemon('Pikachu', 4), energy(56)]
    expect(sameCards([a, b], [{ ...b }, { ...a }])).toBe(true)
    expect(sameCards([a, b], [a, { ...b, count: 55 }])).toBe(false)
    expect(sameCards([a, b], [a])).toBe(false)
    expect(sameCards([a], [a, b])).toBe(false)
    expect(sameCards([a, b], [a, energy(56)])).toBe(false)
  })
})

describe('many practice hands', () => {
  it('shuffles into every order equally often, without changing the original', () => {
    const items = ['a', 'b', 'c', 'd']
    const random = createRandom(SEED)
    const orders = new Map<string, number>()
    for (let round = 0; round < 24_000; round++) {
      const order = shuffle(items, random).join('')
      orders.set(order, (orders.get(order) ?? 0) + 1)
    }
    expect(items).toEqual(['a', 'b', 'c', 'd'])
    expect(orders.size).toBe(24)
    // 1000 of each are expected, with a standard error of 31.
    for (const count of orders.values()) expect(Math.abs(count - 1000)).toBeLessThan(155)
  })

  it.each([
    ['10 Basic Pokémon', () => [pokemon('Pikachu', 4), pokemon('Eevee', 6), energy(50)]],
    ['few Basic Pokémon', () => [pokemon('Pikachu', 2), card('Poké Ball', 4), energy(54)]],
    [
      'other cards that can start',
      () => [
        pokemon('Scorbunny', 4),
        cinderace(3),
        card('Snorlax Doll', 2, { canStart: true }),
        energy(51),
      ],
    ],
  ])(
    'agree with the odds for %s',
    (_name, createDeck) => {
      const GAMES = 40_000
      const TURNS = 3
      const deck = createDeck()
      const odds = getDeckOdds(deck)
      if (!odds.known) throw new Error(odds.problems.join(' '))
      const names = odds.names.map((name) => ({
        name,
        hand: Array.from({ length: 8 }, () => 0),
        prized: Array.from({ length: 7 }, () => 0),
        byTurn: 0,
      }))
      const random = createRandom(SEED)
      let mulligans = 0
      for (let round = 0; round < GAMES; round++) {
        let game = startPractice(deck, random)
        while (game.phase === 'mulligan') game = drawAgain(game, random)
        // The odds assume that the player keeps every hand that can start.
        game = keepHand(game)
        mulligans += game.mulligans
        for (let turn = 1; turn <= TURNS; turn++) game = drawForTurn(game)
        for (const tally of names) {
          const copies = (cards: PracticeGame['left']) =>
            cards.filter(({ card }) => card.name === tally.name.name).length
          const inHand = copies(game.openingHand)
          tally.hand[inHand]!++
          tally.prized[copies(game.prizes)]!++
          if (inHand + copies(game.drawn) > 0) tally.byTurn++
        }
      }

      // 5 standard errors at the most uncertain chance, 50%.
      const close = (times: number, total: number, chance: number) =>
        expect(Math.abs(times / total - chance)).toBeLessThan(0.0125)
      close(mulligans, GAMES + mulligans, odds.mulligan)
      for (const { name, hand, prized, byTurn } of names) {
        const inHand = handChances(name, odds.starters)
        for (const [copies, games] of hand.entries()) close(games, GAMES, inHand[copies] ?? 0)
        const inPrizes = prizeChances(name, odds.starters)
        for (const [copies, games] of prized.entries()) close(games, GAMES, inPrizes[copies] ?? 0)
        close(byTurn, GAMES, chanceByTurn(name, odds.starters, TURNS))
      }
    },
    60_000,
  )
})
