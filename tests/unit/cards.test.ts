import { describe, expect, it } from 'vitest'
import { checkCards, type ExpectedSet } from '../../src/core/cards/check'
import { enrichCards, ownTags, type ReferenceCard } from '../../src/core/cards/enrich'
import {
  basicEnergyName,
  cleanMark,
  cleanModifier,
  cleanStage,
  cleanText,
  nameKey,
  parseDamage,
} from '../../src/core/cards/normalize'
import type { Attack, Card } from '../../src/shared/cards'

const attack = (name: string): Attack => ({
  name,
  cost: ['Colorless'],
  damage: 10,
  damageSymbol: null,
  effect: null,
})

function card(changes: Partial<Card> = {}): Card {
  return {
    id: 'sv05-001',
    setId: 'sv05',
    number: '001',
    name: 'Scyther',
    category: 'Pokemon',
    hp: 70,
    stage: 'Basic',
    evolvesFrom: null,
    retreat: 1,
    mark: 'H',
    rarity: 'Common',
    artist: null,
    trainerType: null,
    energyType: null,
    effect: null,
    image: null,
    types: ['Grass'],
    attacks: [attack('Slash')],
    abilities: [],
    weaknesses: [{ type: 'Fire', value: '×2' }],
    resistances: [],
    tags: [],
    variants: ['normal'],
    ...changes,
  }
}

const trainer = (changes: Partial<Card> = {}) =>
  card({
    name: 'Aarune',
    category: 'Trainer',
    hp: null,
    stage: null,
    types: [],
    attacks: [],
    weaknesses: [],
    trainerType: 'Supporter',
    effect: 'Draw 2 cards.',
    ...changes,
  })

const only = (cards: Card[], references: ReferenceCard[] = [], corrections = []) => {
  const result = enrichCards(cards, references, corrections)
  return { ...result, card: result.cards[0]! }
}

describe('normalizing', () => {
  it.each([
    ['70×', 70, '×'],
    ['30+', 30, '+'],
    ['50-', 50, '-'],
    ['120', 120, null],
    [60, 60, null],
    ['', null, null],
    [null, null, null],
    ['lots', null, 'lots'],
  ])('splits damage %j', (raw, damage, damageSymbol) => {
    expect(parseDamage(raw)).toEqual({ damage, damageSymbol })
  })

  it('recognises Basic Energy by its name only', () => {
    expect(basicEnergyName('Grass Energy')).toBe('Basic Grass Energy')
    expect(basicEnergyName('Basic Metal Energy')).toBe('Basic Metal Energy')
    for (const special of ['Prism Energy', 'Growing Grass Energy', 'Jet Energy']) {
      expect(basicEnergyName(special)).toBeNull()
    }
  })

  it('cleans marks, stages and modifiers', () => {
    expect([cleanMark('j'), cleanMark('None'), cleanMark(null)]).toEqual(['J', null, null])
    expect([cleanStage('Stage1'), cleanStage('Basic')]).toEqual(['Stage 1', 'Basic'])
    expect([cleanModifier('x2'), cleanModifier('×2'), cleanModifier('-30')]).toEqual([
      '×2',
      '×2',
      '-30',
    ])
  })

  it('turns HTML into plain text with energy codes', () => {
    const icon = '<span class="energy-symbol Fire" title="Fire"></span>'
    expect(cleanText(`<p>Discard a ${icon} Energy. <em>(Really.)</em></p>`)).toBe(
      'Discard a {R} Energy. (Really.)',
    )
    expect(cleanText('It provides {C} Energy.\n\nNo more.')).toBe(
      'It provides {C} Energy.\nNo more.',
    )
    expect(cleanText('')).toBeNull()
  })

  it('compares names across spellings', () => {
    expect(nameKey('Nidoran ♀')).toBe(nameKey('Nidoran♀'))
    expect(nameKey('Nidoran♀')).not.toBe(nameKey('Nidoran♂'))
    expect(nameKey('Flabébé')).toBe('flabebe')
    expect(nameKey('Genesect-EX')).toBe(nameKey('Genesect EX'))
  })
})

describe('completing cards', () => {
  it('fills gaps from the second source', () => {
    const { card: result, filled } = only(
      [card({ mark: null, weaknesses: [] })],
      [card({ number: '1', tags: ['Ancient'], resistances: [{ type: 'Water', value: '-30' }] })],
    )
    expect(result).toMatchObject({
      mark: 'H',
      weaknesses: [{ type: 'Fire', value: '×2' }],
      resistances: [{ type: 'Water', value: '-30' }],
      tags: ['Ancient'],
    })
    expect(filled).toEqual({ mark: 1, weaknesses: 1, resistances: 1 })
  })

  it('repairs evolved Pokémon listed as Basic', () => {
    const { card: result } = only(
      [card({ name: 'Mega Golurk ex' })],
      [card({ name: 'Mega Golurk ex', stage: 'Stage 1', evolvesFrom: 'Golett' })],
    )
    expect(result).toMatchObject({ stage: 'Stage 1', evolvesFrom: 'Golett' })
  })

  it('keeps the main mark on a conflict, and reports it until a correction settles it', () => {
    const cards = [card({ mark: 'G' })]
    const references = [card({ mark: 'H' })]
    const open = enrichCards(cards, references, [])
    expect(open.cards[0]?.mark).toBe('G')
    expect(open.issues).toMatchObject([{ kind: 'source-conflict', subject: 'sv05-001' }])

    const fix = { id: 'sv05-001', set: { mark: 'H' }, reason: 'test' }
    const settled = enrichCards(cards, references, [fix])
    expect(settled.cards[0]?.mark).toBe('H')
    expect(settled.issues).toEqual([])
  })

  it('does not match a different card that has the same number', () => {
    const { card: result } = only(
      [card({ name: 'Escavalier' })],
      [card({ name: 'Antique Cover Fossil', tags: ['Tera'] })],
    )
    expect(result.tags).toEqual([])
  })

  it('finds the same card when the second source has a wrong number', () => {
    const { card: result } = only([card()], [card({ number: '60', tags: ['Future'] })])
    expect(result.tags).toEqual(['Future'])
  })

  it('does not match a different card with the same name in the same set', () => {
    const other = card({ number: '60', attacks: [attack('Bite')], mark: 'G', tags: ['Ancient'] })
    const { card: result, issues } = only([card()], [other])
    expect(result.tags).toEqual([])
    expect(issues).toEqual([])
  })

  it('reports a playable card whose missing Weakness cannot be confirmed', () => {
    const { issues } = only([card({ weaknesses: [] })])
    expect(issues).toMatchObject([{ kind: 'missing-data', subject: 'sv05-001' }])
    expect(only([card({ weaknesses: [], mark: null })]).issues).toEqual([])
  })

  it('copies tags from the same card in another set, but not from its namesake', () => {
    const promo = card({ id: 'mep-001', setId: 'mep' })
    const twin = card({ setId: 'sv06', tags: ['Tera'] })
    const namesake = card({ setId: 'sv07', attacks: [attack('Bite')], tags: ['Ancient'] })
    expect(only([promo], [twin, namesake]).card.tags).toEqual(['Tera'])
  })

  it('fills missing Trainer text', () => {
    const { card: result } = only([trainer({ effect: null })], [trainer()])
    expect(result.effect).toBe('Draw 2 cards.')
  })

  it('takes evolutions from other printings only when they agree', () => {
    const evolved = { name: 'Raichu', stage: 'Stage 1' }
    const missing = card({ ...evolved, id: 'a' })
    const pikachu = card({ ...evolved, id: 'b', evolvesFrom: 'Pikachu' })
    const other = card({ ...evolved, id: 'c', evolvesFrom: 'Pikachu ex' })
    expect(only([missing, pikachu]).card.evolvesFrom).toBe('Pikachu')
    expect(only([missing, pikachu, other]).card.evolvesFrom).toBeNull()
  })

  it('reports corrections for cards that do not exist', () => {
    const { issues } = enrichCards([card()], [card()], [{ id: 'gone', set: {}, reason: 'test' }])
    expect(issues).toMatchObject([{ kind: 'unused-correction', subject: 'gone' }])
  })

  it('does not change its input', () => {
    const input = card({ mark: null })
    enrichCards([input], [card()], [])
    expect(input.mark).toBeNull()
  })

  it('reads tags from the card itself', () => {
    expect(ownTags(card({ name: 'Mega Lucario ex' }))).toEqual(['ex', 'Mega', 'Rule Box'])
    expect(ownTags(card({ name: 'Meganium' }))).toEqual([])
    expect(ownTags(card({ name: 'Exeggutor' }))).toEqual([])
    expect(ownTags(card({ name: 'Genesect EX' }))).toEqual(['Rule Box'])
    expect(ownTags(trainer({ rarity: 'ACE SPEC Rare' }))).toEqual(['ACE SPEC'])
  })
})

describe('checking a download', () => {
  const set: ExpectedSet = { id: 'sv05', name: 'Temporal Forces', known: true, cards: 1 }
  const kinds = (cards: Card[], sets = [set]) =>
    checkCards(cards, sets, ['H']).map((issue) => issue.kind)

  it('accepts complete cards', () => {
    expect(kinds([card(), trainer({ id: 'sv05-002' })])).toEqual([])
  })

  it('refuses duplicates, empty sets and large gaps', () => {
    expect(() => kinds([card(), card()])).toThrow(/twice/)
    expect(() => kinds([])).toThrow(/no cards for Temporal Forces/)
    expect(() => kinds([card()], [{ ...set, cards: 10 }])).toThrow(/1 of 10/)
  })

  it('accepts a new set but reports it, even while it is still empty', () => {
    const next = { id: 'me07', name: 'Next', known: false, cards: 120 }
    expect(kinds([card()], [set, next])).toEqual(['unknown-set', 'incomplete-set'])
  })

  it('reports unknown and missing values', () => {
    expect(kinds([card({ mark: 'K' })])).toEqual(['unknown-value'])
    expect(kinds([card({ types: ['Sound'] })])).toEqual(['unknown-value'])
    expect(kinds([card({ stage: 'Stage 1' })])).toEqual(['missing-data'])
    expect(kinds([trainer({ effect: null })])).toEqual(['missing-data'])
    expect(kinds([trainer({ trainerType: 'Gadget' })])).toEqual(['unknown-value'])
  })
})
