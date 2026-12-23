import { describe, expect, it } from 'vitest'
import { formatDeckText, matchDeckText, type Printing } from '../../src/core/deckText'
import type { DeckCard } from '../../src/shared/decks'
import { LIVE_CARDS } from '../samples/liveCards'
import {
  LIVE_DECKS,
  N_ZOROARK,
  N_ZOROARK_PROMO,
  UMBREON,
  UMBREON_LIMITLESS,
} from '../samples/liveDecks'

function printing(
  [id, name, kind, setName, setCode, number]: (typeof LIVE_CARDS)[number],
  changes: Partial<Printing> = {},
): Printing {
  return {
    id,
    name,
    kind,
    setName,
    setCode,
    number,
    mark: 'H',
    rarity: null,
    legality: { status: 'legal', reason: 'Regulation mark H is legal' },
    // Different Pokémon share names. For other cards the name is enough.
    sameCard: kind === 'Pokemon' ? id : name,
    ...changes,
  }
}

const stored = LIVE_CARDS.map((card) => printing(card))
const match = (text: string, extra: Printing[] = []) => matchDeckText(text, [...stored, ...extra])

const toDeck = (cards: { id: string; count: number }[], from = stored): DeckCard[] =>
  cards.map(({ id, count }) => ({
    ...from.find((card) => card.id === id)!,
    count,
    missing: false,
    stage: null,
    tags: [],
    evolvesFrom: [],
    attackTypes: [],
    canStart: false,
    hasOtherPrintings: false,
  }))

/** Copies by card id, with equal lines added up as an import does. */
function countLines(text: string, extra: Printing[] = []): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const { cardId, count } of match(text, extra).lines) {
    if (cardId) counts[cardId] = (counts[cardId] ?? 0) + count
  }
  return counts
}
const asCards = (counts: Record<string, number>) =>
  Object.entries(counts).map(([id, count]) => ({ id, count }))

describe('reading real exports', () => {
  it.each(Object.entries(LIVE_DECKS))('finds all 60 cards of %s', (_name, text) => {
    const { lines, notices } = match(text)
    expect(notices).toEqual([])
    expect(Object.values(countLines(text)).reduce((a, b) => a + b, 0)).toBe(60)
    const unsure = lines.filter(({ status }) => status !== 'matched').map(({ text }) => text)
    expect(unsure).toEqual(
      text === UMBREON ? ['1 Air Balloon SSH 156', '1 Ultra Ball CRZ 146'] : [],
    )
  })

  it('reads Energy icons, numbers without zeros and equal lines', () => {
    const counts = countLines(UMBREON)
    expect(counts['mee-015']).toBe(4)
    expect(counts['me05-084']).toBe(2)
    expect(counts['30th-057']).toBe(2)
    expect(counts['me02-067']).toBe(3)
  })

  it('reads the code PR-SV that Live has for SVP promos', () => {
    expect(countLines(N_ZOROARK_PROMO)).toMatchObject({ 'sv09-097': 3, 'svp-189': 1 })
    for (const line of ["1 N's Zorua SVP 189", "1 N's Zorua PR-SV 189 PH"]) {
      expect(match(line).lines[0]).toMatchObject({ status: 'matched', cardId: 'svp-189' })
    }
  })

  it('accepts Windows line ends, extra spaces and separate accents', () => {
    const text = `\uFEFF${N_ZOROARK.normalize('NFD').replace(/\n/g, ' \r\n').replace(/ /g, '  ')}`
    expect(match(text).notices).toEqual([])
    expect(countLines(text)).toEqual(countLines(N_ZOROARK))
  })
})

describe('lines that are not certain', () => {
  const only = (text: string, extra?: Printing[]) => match(text, extra).lines[0]!
  const [eevee117, eevee118] = ['30th-117', '30th-118']

  it('suggests another printing of a Trainer, also without a set', () => {
    expect(only('1 Ultra Ball CRZ 146')).toMatchObject({ status: 'check', count: 1 })
    expect(only('1 Ultra Ball CRZ 146').message).toContain('no set with the code CRZ')
    expect(only('4 Ultra Ball').message).toContain('no set code and number')
    // The last words could be mistaken for a set code and a number.
    expect(only("4 N's PP Up")).toMatchObject({ status: 'check', cardId: 'sv09-153' })
    expect(only("1 Boss's Orders SWSHALT 127").message).toContain('special versions')
  })

  it('ignores a word after the number, such as PH', () => {
    expect(only("4 N's Zorua JTG 97 PH")).toMatchObject({ status: 'matched', cardId: 'sv09-097' })
    expect(only('8 Basic {D} Energy MEE 7 PH')).toMatchObject({
      status: 'matched',
      cardId: 'mee-007',
    })
    expect(only('1 Budew PRE 5 PH')).toMatchObject({ status: 'check', cardId: 'sv08.5-004' })
  })

  it('prefers a legal printing', () => {
    const illegal = printing(['old-1', 'Test Ball', 'Item', 'Old', 'OLD', '1'], {
      legality: { status: 'not-legal', reason: 'x' },
    })
    const legal = printing(['new-1', 'Test Ball', 'Item', 'New', 'NEW', '1'])
    expect(only('1 Test Ball XYZ 1', [illegal, legal]).cardId).toBe('new-1')
    expect(only('1 Test Ball XYZ 1', [illegal]).cardId).toBe('old-1')
  })

  it('never picks between different Pokémon with the same name', () => {
    const eevee = only('1 Eevee 30C 999')
    expect(eevee).toMatchObject({ status: 'choose', cardId: null })
    expect(eevee.choices.map(({ id }) => id)).toEqual([eevee117, eevee118])
    // Only one is stored, but the line can mean a card the app does not have.
    expect(only('1 Budew XYZ 5')).toMatchObject({ status: 'choose', cardId: null })
    expect(only('1 Budew XYZ 5').message).toContain('It can be another card with this name')
    expect(only('1 Eevee XYZ 5').message).toContain('Different cards have this name')
    expect(only('1 Budew PRE 5')).toMatchObject({ status: 'check', cardId: 'sv08.5-004' })
  })

  it('compares the name, because two sets share the code 30C', () => {
    const other = printing(['30th-c-057', 'Charizard', 'Pokemon', 'Classic', '30C', '057'])
    expect(only('1 Zeraora 30C 57', [other])).toMatchObject({
      status: 'matched',
      cardId: '30th-057',
    })
    expect(only('1 Charizard 30C 57', [other]).cardId).toBe('30th-c-057')
    expect(only('1 Budew 30C 57')).toMatchObject({ status: 'check', cardId: 'sv08.5-004' })
    expect(only('1 Budew 30C 57').message).toContain('30C 57 is Zeraora.')
  })

  it('keeps every line it cannot use', () => {
    const { lines } = match('Hello\n0 Budew PRE 4\n61 Budew PRE 4\n* 1 Budew PRE 4\n1 Nobody PRE 4')
    expect(lines.map(({ line, status, count }) => [line, status, count])).toEqual([
      [1, 'unmatched', 0],
      [2, 'unmatched', 0],
      [3, 'unmatched', 0],
      [4, 'unmatched', 0],
      [5, 'unmatched', 1],
    ])
  })

  it('notices when the text is not complete', () => {
    const lost = match(N_ZOROARK.replace("4 N's Zorua JTG 97\n", '')).notices
    expect(lost).toHaveLength(2)
    expect(lost[0]).toContain('"Pokémon: 11", but that part has 10 lines')
    expect(lost[1]).toContain('60 cards in total, but its lines add up to 56')
    // Limitless counts cards in the headings, not lines.
    expect(match("Pokémon: 5\n4 N's Zorua JTG 97\n1 Budew PRE 4").notices).toEqual([])
  })
})

describe('export', () => {
  it.each([N_ZOROARK, N_ZOROARK_PROMO])('writes what Live writes', (original) => {
    const text = formatDeckText(toDeck(asCards(countLines(original))), stored).text
    const sorted = (deck: string) => deck.split('\n\n').map((part) => part.split('\n').sort())
    expect(sorted(text)).toEqual(sorted(original))
  })

  it.each(Object.entries(LIVE_DECKS))('gives the same deck again: %s', (_name, original) => {
    const counts = countLines(original)
    const { text, warnings } = formatDeckText(toDeck(asCards(counts)), stored)
    expect(warnings).toEqual([])
    const again = match(text)
    expect(again.notices).toEqual([])
    expect(again.lines.every(({ status }) => status === 'matched')).toBe(true)
    expect(countLines(text)).toEqual(counts)
  })

  it('gives the same deck again after going through Limitless', () => {
    const { lines, notices } = match(UMBREON_LIMITLESS)
    expect(notices).toEqual([])
    expect(lines.filter(({ status }) => status !== 'matched')).toEqual([])
    // The printings that the app suggested for the two sets it does not have.
    const imported = UMBREON.replace('SSH 156', 'ASC 181').replace('CRZ 146', '30C 128')
    expect(countLines(UMBREON_LIMITLESS)).toEqual(countLines(imported))
  })

  it('writes the type of Energy as an icon, but not in other names', () => {
    const cards = [
      printing(['x-1', 'Growing Grass Energy', 'Special Energy', 'X', 'XXX', '001']),
      printing(['x-2', 'Fire Energy', 'Item', 'X', 'XXX', '002']),
    ]
    const { text } = formatDeckText(
      toDeck(
        [
          { id: 'x-1', count: 1 },
          { id: 'x-2', count: 1 },
        ],
        cards,
      ),
      [],
    )
    expect(text).toBe(
      'Trainer: 1\n1 Fire Energy XXX 2\n\nEnergy: 1\n1 Growing {G} Energy XXX 1\n\nTotal Cards: 2',
    )
  })

  it('says what it leaves out and which numbers are shared', () => {
    const other = printing(['30th-c-057', 'Charizard', 'Pokemon', 'Classic', '30C', '057'])
    const [zeraora, budew] = toDeck([
      { id: '30th-057', count: 1 },
      { id: 'sv08.5-004', count: 2 },
    ])
    const { text, warnings } = formatDeckText(
      [zeraora!, { ...budew!, missing: true }],
      [...stored, other],
    )
    expect(text).toBe('Pokémon: 1\n1 Zeraora 30C 57\n\nTotal Cards: 1')
    expect(warnings[0]).toContain('2 Budew PRE 004')
    expect(warnings[1]).toContain('Zeraora 30C 057')
  })
})
