import { describe, expect, it } from 'vitest'
import { earlierStages } from '../../src/core/cards/evolution'
import { getEnergyChart, getEvolutionLines } from '../../src/core/deckCharts'
import type { DeckCard } from '../../src/shared/decks'

let next = 1
const card = (name: string, count: number, changes: Partial<DeckCard> = {}): DeckCard => ({
  id: `tst-${next}`,
  name,
  kind: 'Pokemon',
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
  rarity: null,
  count,
  missing: false,
  ...changes,
})
const energy = (name: string, count: number, kind = 'Basic Energy') => card(name, count, { kind })

describe('energy chart', () => {
  it('compares Basic Energy with the types that attacks need', () => {
    const chart = getEnergyChart([
      card('Charizard ex', 2, { attackTypes: ['Fire', 'Darkness'] }),
      card('Charizard ex', 1, { attackTypes: ['Fire'] }),
      card('Snorlax', 4),
      energy('Basic Fire Energy', 5),
      energy('Basic Fire Energy', 3),
      energy('Basic Grass Energy', 1),
      energy('Prism Energy', 2, 'Special Energy'),
      energy('Prism Energy', 1, 'Special Energy'),
      energy('Jet Energy', 1, 'Special Energy'),
    ])
    expect(chart).toEqual({
      types: [
        { type: 'Grass', energy: 1, pokemon: 0 },
        { type: 'Fire', energy: 8, pokemon: 3 },
        { type: 'Darkness', energy: 0, pokemon: 2 },
      ],
      special: [
        { name: 'Jet Energy', count: 1 },
        { name: 'Prism Energy', count: 3 },
      ],
    })
  })
})

describe('energy that left the card data', () => {
  it('counts Basic Energy, because its name gives the type', () => {
    const gone = { kind: '', missing: true }
    expect(
      getEnergyChart([
        card('Basic Fire Energy', 3, gone),
        energy('Basic Fire Energy', 2),
        card('Jet Energy', 1, gone),
      ]),
    ).toEqual({ types: [{ type: 'Fire', energy: 5, pokemon: 0 }], special: [] })
  })
})

describe('evolution lines', () => {
  const evolved = (name: string, count: number, ...evolvesFrom: string[]) =>
    card(name, count, { evolvesFrom: evolvesFrom.map((from) => [from]) })

  it('shows every step with its copies across printings', () => {
    expect(
      getEvolutionLines([
        evolved('Umbreon ex', 2, 'Eevee'),
        evolved('Charizard ex', 2, 'Charmander', 'Charmeleon'),
        card('Charmander', 1),
        card('Charmander', 3),
        card('Eevee', 2),
        evolved('Espeon', 1, 'Eevee'),
        // Does not evolve in this deck.
        card('Snorlax', 1),
      ]),
    ).toEqual([
      [
        [{ name: 'Charmander', count: 4 }],
        [{ name: 'Charmeleon', count: 0 }],
        [{ name: 'Charizard ex', count: 2 }],
      ],
      [
        [{ name: 'Eevee', count: 2 }],
        [
          { name: 'Espeon', count: 1 },
          { name: 'Umbreon ex', count: 2 },
        ],
      ],
    ])
  })

  it('counts Fossil Items and cards that left the card data as first steps', () => {
    const lines = getEvolutionLines([
      card('Antique Dome Fossil', 3, { kind: 'Item' }),
      evolved('Kabuto', 2, 'Antique Dome Fossil'),
      card('Pikachu', 4, { kind: '', missing: true }),
      evolved('Raichu', 2, 'Pikachu'),
    ])
    expect(lines.map(([first]) => first)).toEqual([
      [{ name: 'Antique Dome Fossil', count: 3 }],
      [{ name: 'Pikachu', count: 4 }],
    ])
  })

  it('names other first cards only when the deck has none of them', () => {
    const either = card('Either', 1, { evolvesFrom: [['One', 'Two']] })
    expect(getEvolutionLines([either, card('Two', 1)])[0]![0]).toEqual([{ name: 'Two', count: 1 }])
    expect(getEvolutionLines([either])[0]![0]).toHaveLength(2)
  })
})

describe('earlier stages', () => {
  const LINKS = [
    { name: 'Charmeleon', evolvesFrom: 'Charmander' },
    { name: 'Charizard ex', evolvesFrom: 'Charmeleon' },
  ]
  it('lists them from first to last', () => {
    expect(earlierStages(LINKS[1]!, LINKS)).toEqual([['Charmander'], ['Charmeleon']])
    expect(earlierStages({ name: 'Charmander', evolvesFrom: null }, LINKS)).toEqual([])
  })
  it('does not go round in circles', () => {
    const wrong = { name: 'Charmander', evolvesFrom: 'Charizard ex' }
    expect(earlierStages(wrong, [...LINKS, wrong])).toEqual([['Charmeleon'], ['Charizard ex']])
  })
})
