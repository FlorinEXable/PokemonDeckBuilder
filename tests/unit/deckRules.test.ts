import { describe, expect, it } from 'vitest'
import { checkDeck } from '../../src/core/deckRules'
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
  rarity: null,
  count,
  missing: false,
  ...changes,
})
const pokemon = (name: string, count: number, stage = 'Basic') =>
  card(name, count, { kind: 'Pokemon', stage })
const energy = (count: number, name = 'Basic Fire Energy') =>
  card(name, count, { kind: 'Basic Energy', mark: null })
const aceSpec = (name: string, count: number) => card(name, count, { tags: ['ACE SPEC'] })
const refused = (name: string, reason: string, status: 'not-legal' | 'not-yet-legal') =>
  card(name, 1, { legality: { status, reason } })

const total = (cards: DeckCard[]) => cards.reduce((sum, { count }) => sum + count, 0)
/** Adds Basic Energy up to 60 cards, so that only the tested rule can fail. */
const fill = (...cards: DeckCard[]) => [...cards, energy(60 - total(cards))]
const messages = (cards: DeckCard[]) => checkDeck(cards).map(({ message }) => message)

describe('deck rules', () => {
  it('accepts a deck that follows every rule', () => {
    expect(checkDeck(fill(pokemon('Pikachu', 4), aceSpec('Prime Catcher', 1)))).toEqual([])
  })

  it('wants exactly 60 cards', () => {
    const pikachu = pokemon('Pikachu', 1)
    expect(messages([pikachu, energy(59)])).toEqual([])
    expect(messages([pikachu, energy(58)])).toEqual(['Add 1 card.'])
    expect(messages([pikachu, energy(61)])).toEqual(['Remove 2 cards.'])
    expect(checkDeck([]).map(({ rule }) => rule)).toEqual(['size', 'basic-pokemon'])
  })

  it('wants a Basic Pokémon', () => {
    const none = ['Add a Basic Pokémon.']
    expect(messages(fill(pokemon('Raichu', 1, 'Stage 1')))).toEqual(none)
    // Only a Basic Pokémon in play.
    expect(messages(fill(card('Antique Helix Fossil', 4)))).toEqual(none)
    expect(messages(fill(pokemon('Pikachu', 1), pokemon('Raichu', 1, 'Stage 1')))).toEqual([])
  })

  it('allows 4 cards with the same name across printings and different cards', () => {
    expect(messages(fill(pokemon('Pikachu', 2), pokemon('Pikachu', 2)))).toEqual([])
    const [first, second] = [pokemon('Pikachu', 2), pokemon('Pikachu', 3)]
    expect(checkDeck(fill(first, second))).toEqual([
      {
        rule: 'same-name',
        message: '5 cards named Pikachu (limit 4).',
        cardIds: [first.id, second.id],
      },
    ])
  })

  it('counts names that differ in ex, owner or form apart', () => {
    const names = ['Meowth', 'Meowth ex', 'Meowth-EX', 'Alolan Meowth', "Rocket's Meowth"]
    expect(messages(fill(...names.map((name) => pokemon(name, 4))))).toEqual([])
  })

  it('limits Special Energy, but not Basic Energy', () => {
    const special = (count: number) => card('Prism Energy', count, { kind: 'Special Energy' })
    const pikachu = pokemon('Pikachu', 1)
    expect(messages(fill(pikachu, special(4)))).toEqual([])
    expect(messages(fill(pikachu, special(5)))).toEqual(['5 cards named Prism Energy (limit 4).'])
    expect(messages(fill(pikachu, energy(20), energy(20, 'Basic Water Energy')))).toEqual([])
  })

  it('allows one ACE SPEC card, whatever its name', () => {
    const pikachu = pokemon('Pikachu', 1)
    expect(messages(fill(pikachu, aceSpec('Prime Catcher', 1)))).toEqual([])
    expect(messages(fill(pikachu, aceSpec('Prime Catcher', 2)))).toEqual([
      '2 ACE SPEC cards (limit 1): Prime Catcher.',
    ])
    expect(messages(fill(pikachu, aceSpec('Prime Catcher', 1), aceSpec('Master Ball', 1)))).toEqual(
      ['2 ACE SPEC cards (limit 1): Prime Catcher, Master Ball.'],
    )
  })

  it('refuses cards that are not legal, once for each reason', () => {
    const mark = 'Regulation mark G is not legal'
    const wait = 'Not tournament legal until 2027-01-29'
    const cards = [
      refused('Iono', mark, 'not-legal'),
      refused('Arven', mark, 'not-legal'),
      refused('New card', wait, 'not-yet-legal'),
    ]
    const [iono, arven, fresh] = cards.map((item) => `${item.name} TST ${item.number}`)
    expect(messages(fill(pokemon('Pikachu', 1), ...cards))).toEqual([
      `${mark}: ${iono}, ${arven}.`,
      `${wait}: ${fresh}.`,
    ])
  })

  it('reports a card that left the card data, without guessing what it was', () => {
    const missing = (name: string, count: number) =>
      card(name, count, {
        kind: '',
        missing: true,
        legality: { status: 'not-legal', reason: 'No longer in the card data' },
      })
    const rules = (...cards: DeckCard[]) => checkDeck(cards).map(({ rule }) => rule)
    expect(rules(missing('Pikachu', 1), energy(59))).toEqual(['legality'])
    expect(rules(missing('Basic Fire Energy', 10), energy(50))).toEqual(['legality'])
    expect(rules(missing('Pikachu', 3), pokemon('Pikachu', 2), energy(55))).toEqual([
      'same-name',
      'legality',
    ])
  })
})
