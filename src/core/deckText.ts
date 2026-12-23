import type { CardListItem } from '../shared/browse'
import type { DeckCard } from '../shared/decks'
import type { DeckExport, ImportLine, ImportPreview } from '../shared/deckText'
import { MAX_COPIES } from '../shared/decks'
import { deckNameKey, ENERGY_CODES, numberKey } from './cards/normalize'
import { groupDeck } from './deck'
import { describeCard } from './deckRules'

/**
 * Reads and writes the text that Pokémon TCG Live copies. The format is known only from real
 * exports; IMPLEMENTATION_PLAN.md, phase 4, lists what they confirm and what they do not.
 */

/** A stored card that a line can mean. */
export interface Printing extends CardListItem {
  /** Equal for printings of the same card. See sameCardKey. */
  sameCard: string
}

/** Set codes that Live writes differently, by the code that the cards have. */
const LIVE_CODES: Readonly<Record<string, string>> = { SVP: 'PR-SV' }

const toLiveCode = (code: string | null) => (code && LIVE_CODES[code]) ?? code
const fromLiveCode = (code: string) =>
  Object.keys(LIVE_CODES).find((known) => LIVE_CODES[known] === code) ?? code

const SECTIONS = ['Pokémon', 'Trainer', 'Energy'] as const
type Section = (typeof SECTIONS)[number]

export interface ParsedLine {
  /** Place in the text, from 1. */
  line: number
  text: string
  /** Null when the line cannot be read. */
  card: { count: number; name: string; code: string | null; number: string | null } | null
}

interface ParsedDeck {
  lines: ParsedLine[]
  /** Differences between the lines and the totals in the text. */
  notices: string[]
}

/** Reads every line. `codes` are the known set codes. */
export function parseDeckText(text: string, codes: ReadonlySet<string>): ParsedDeck {
  const lines: ParsedLine[] = []
  const sections: { title: string; stated: number; from: number }[] = []
  const totals: number[] = []
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const clean = raw
      .normalize('NFC')
      .replace(/[\s\uFEFF]+/g, ' ')
      .trim()
    if (!clean) return
    const section = /^(Pok[ée]mon|Trainer|Energy): ?(\d+)$/i.exec(clean)
    const total = /^Total Cards: ?(\d+)$/i.exec(clean)
    if (section) {
      sections.push({ title: section[1]!, stated: Number(section[2]), from: lines.length })
    } else if (total) totals.push(Number(total[1]))
    else lines.push({ line: index + 1, text: clean, card: parseCard(clean, codes) })
  })

  const count = (part: readonly ParsedLine[]) =>
    part.reduce((sum, { card }) => sum + (card?.count ?? 0), 0)
  const notices = sections.flatMap(({ title, stated, from }, index) => {
    const part = lines.slice(from, sections[index + 1]?.from)
    // Live counts the lines. Other tools that write this format count the cards.
    if (stated === part.length || stated === count(part)) return []
    return [
      `The text announces "${title}: ${stated}", but that part has ${part.length} ` +
        `${part.length === 1 ? 'line' : 'lines'}. Something may be missing.`,
    ]
  })
  for (const stated of totals) {
    if (stated !== count(lines)) {
      notices.push(
        `The text announces ${stated} cards in total, but its lines add up to ${count(lines)}.`,
      )
    }
  }
  return { lines, notices }
}

function parseCard(text: string, codes: ReadonlySet<string>): ParsedLine['card'] {
  const match = /^(\d+) (.+)$/.exec(text)
  const count = Number(match?.[1])
  if (!match || count < 1 || count > MAX_COPIES) return null
  const rest = match[2]!
  const printing = /^(.+) (\S+) (\S+)$/.exec(rest)
  if (printing) {
    const [, name, written, number] = printing as unknown as [string, string, string, string]
    const code = fromLiveCode(written)
    // An unknown code must look like one, because names such as "N's PP Up" can stand alone.
    if (codes.has(code) || (/^[A-Z0-9-]*[A-Z][A-Z0-9-]*$/.test(code) && /\d/.test(number))) {
      return { count, name: readName(name), code, number }
    }
  }
  // Some lists mark a special version after the number, such as "MEG 125 PH".
  const marked = /^(.+) (\S+) (\S+) \S+$/.exec(rest)
  if (marked) {
    const [, name, written, number] = marked as unknown as [string, string, string, string]
    const code = fromLiveCode(written)
    if (codes.has(code)) return { count, name: readName(name), code, number }
  }
  return { count, name: readName(rest), code: null, number: null }
}

/** Live writes "Basic {D} Energy" and "Voltaic {L} Energy". */
function readName(name: string): string {
  return name.replace(/\{(\w)\}/g, (icon, code: string) => {
    const type = Object.keys(ENERGY_CODES).find((known) => ENERGY_CODES[known] === code)
    return type ?? icon
  })
}

function writeName({ name, kind }: Pick<DeckCard, 'name' | 'kind'>): string {
  const plain = name.replace(/’/g, "'")
  if (sectionOf(kind) !== 'Energy') return plain
  return plain.replace(/(\S+)(?= Energy$)/, (word) =>
    ENERGY_CODES[word] ? `{${ENERGY_CODES[word]}}` : word,
  )
}

/** Finds the card for each line. `printings` are all stored cards, newest first. */
export function matchDeckText(text: string, printings: readonly Printing[]): ImportPreview {
  const codes = new Set(printings.flatMap(({ setCode }) => setCode ?? []))
  const byName = new Map<string, Printing[]>()
  for (const printing of printings) {
    const key = deckNameKey(printing.name)
    const group = byName.get(key)
    if (group) group.push(printing)
    else byName.set(key, [printing])
  }
  const { lines, notices } = parseDeckText(text, codes)
  return { notices, lines: lines.map((line) => matchLine(line, printings, byName, codes)) }
}

function matchLine(
  { line, text, card }: ParsedLine,
  printings: readonly Printing[],
  byName: ReadonlyMap<string, Printing[]>,
  codes: ReadonlySet<string>,
): ImportLine {
  const result = (
    status: ImportLine['status'],
    message: string | null,
    cardId: string | null = null,
    choices: readonly Printing[] = [],
  ): ImportLine => ({
    line,
    text,
    count: card?.count ?? 0,
    status,
    message,
    cardId,
    choices: choices.map(toListItem),
  })
  if (!card) return result('unmatched', 'This line is not a card the app can read.')

  const { code, number } = card
  const named = byName.get(deckNameKey(card.name)) ?? []
  const isPlace = (printing: Printing) =>
    code !== null &&
    printing.setCode === code &&
    numberKey(printing.number) === numberKey(number ?? '')
  // Two sets share the code 30C, so the name must match too.
  const exact = named.filter(isPlace)
  if (exact.length === 1) return result('matched', null, exact[0]!.id, exact)

  const problem = describeProblem(card, printings.filter(isPlace), exact.length, codes)
  if (!named.length) return result('unmatched', `${problem} No card has this name.`)

  const inSet = named.filter((printing) => code !== null && printing.setCode === code)
  const isSame = (group: readonly Printing[]) =>
    new Set(group.map(({ sameCard }) => sameCard)).size === 1
  // Different Pokémon share names. One from a set the app does not have can be any of them, or none.
  const isPokemon = named.some(({ kind }) => kind === 'Pokemon')
  const isUnknownPokemon = isPokemon && code !== null && !codes.has(code)
  const group = inSet.length ? inSet : named
  if (isUnknownPokemon || !isSame(group)) {
    const reason = isSame(group)
      ? 'It can be another card with this name'
      : 'Different cards have this name'
    return result('choose', `${problem} ${reason}: choose one.`, null, named)
  }
  const suggestion = group.find(({ legality }) => legality.status === 'legal') ?? group[0]!
  return result('check', `${problem} Found by name instead.`, suggestion.id, named)
}

/** `sameCard` holds the whole card text, which the interface does not need. */
function toListItem(printing: Printing): CardListItem {
  const { id, name, kind, setName, setCode, number, mark, rarity, legality } = printing
  return { id, name, kind, setName, setCode, number, mark, rarity, legality }
}

function describeProblem(
  { code, number }: NonNullable<ParsedLine['card']>,
  there: readonly Printing[],
  exact: number,
  codes: ReadonlySet<string>,
): string {
  if (code === null) return 'The line has no set code and number.'
  if (exact > 1) return `Several cards are ${code} ${number}.`
  if (there.length) {
    return `${code} ${number} is ${there.map(({ name }) => name).join(' or ')}.`
  }
  if (codes.has(code)) return `The app has no card ${code} ${number}.`
  if (code.endsWith('ALT')) {
    return `${code} is a code that Live uses for special versions, which does not name the real set.`
  }
  return `The app has no set with the code ${code}.`
}

/** Writes a deck as Live does. `printings` are all stored cards. */
export function formatDeckText(
  cards: readonly DeckCard[],
  printings: readonly Pick<CardListItem, 'id' | 'setCode' | 'number'>[],
): DeckExport {
  // The app no longer knows what kind of card these are, so they fit in no part of the text.
  const missing = cards.filter((card) => card.missing)
  const known = groupDeck(cards.filter((card) => !card.missing)).flatMap((group) => group.cards)
  const place = ({ setCode, number }: Pick<CardListItem, 'setCode' | 'number'>) =>
    `${toLiveCode(setCode)} ${numberKey(number).toUpperCase()}`
  const parts = SECTIONS.flatMap((section) => {
    const lines = known
      .filter((card) => sectionOf(card.kind) === section)
      .map((card) =>
        [card.count, writeName(card), card.setCode && place(card)].filter(Boolean).join(' '),
      )
    return lines.length ? [[`${section}: ${lines.length}`, ...lines].join('\n')] : []
  })
  const total = known.reduce((sum, { count }) => sum + count, 0)

  const uses = new Map<string, number>()
  for (const printing of printings) {
    uses.set(place(printing), (uses.get(place(printing)) ?? 0) + 1)
  }
  const shared = known.filter((card) => (uses.get(place(card)) ?? 0) > 1)
  const warnings: string[] = []
  if (missing.length) {
    warnings.push(
      `Left out, because they are no longer in the card data: ${missing
        .map((card) => `${card.count} ${describeCard(card)}`)
        .join(', ')}.`,
    )
  }
  if (shared.length) {
    warnings.push(
      'Another card has the same set code and number, so check that Live picks the right one: ' +
        `${shared.map(describeCard).join(', ')}.`,
    )
  }
  return { text: [...parts, `Total Cards: ${total}`].join('\n\n'), warnings }
}

function sectionOf(kind: string): Section {
  if (kind === 'Pokemon') return 'Pokémon'
  return kind.endsWith('Energy') ? 'Energy' : 'Trainer'
}
