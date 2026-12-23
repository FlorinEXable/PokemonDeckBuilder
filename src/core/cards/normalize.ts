/** Turns the different spellings used by the card sources into one form. */

export const ENERGY_CODES: Readonly<Record<string, string>> = {
  Grass: 'G',
  Fire: 'R',
  Water: 'W',
  Lightning: 'L',
  Psychic: 'P',
  Fighting: 'F',
  Darkness: 'D',
  Metal: 'M',
  Dragon: 'N',
  Colorless: 'C',
  Fairy: 'Y',
}

const BASIC_ENERGY =
  /^(?:Basic )?(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy$/

const TYPE_NAMES = Object.keys(ENERGY_CODES).join('|')
const BRACKET_CODE = new RegExp(`\\[([${Object.values(ENERGY_CODES).join('')}])\\]`, 'g')
const TYPE_NAME = new RegExp(TYPE_NAMES, 'g')
/**
 * Type names that stand for a printed icon, sometimes glued together: "ColorlessColorless less".
 * Names of Special Energy, such as "Growing Grass Energy", are left alone.
 */
const TYPE_ICONS = new RegExp(
  `\\b(?:${TYPE_NAMES})+(?= (?:Pokémon|Mega Evolution Pokémon|less|more)\\b)` +
    `|(?<!\\b(?!Basic )[A-Z][\\w'’-]* )\\b(?:${TYPE_NAMES})+(?= Energy\\b)`,
  'g',
)

export function basicEnergyType(name: string): string | null {
  return BASIC_ENERGY.exec(name)?.[1] ?? null
}

/** The sources mix "Grass Energy" and "Basic Grass Energy" for the same card. */
export function basicEnergyName(name: string): string | null {
  const type = basicEnergyType(name)
  return type ? `Basic ${type} Energy` : null
}

/** For comparing names between sources: ignores case, accents, spaces and punctuation. */
export function nameKey(name: string): string {
  return (basicEnergyName(name) ?? name)
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}♀♂]/gu, '')
    .toLowerCase()
}

/** Equal for names that share the limit of 4 in a deck. "ex" and the older "-EX" are different names. */
export function deckNameKey(name: string): string {
  return /[ -]EX$/.test(name) ? `${nameKey(name)}|EX` : nameKey(name)
}

export function numberKey(number: string): string {
  return number.replace(/^0+(?=\d)/, '').toLowerCase()
}

/** Removes HTML that some card texts contain. Energy icons, also when written as words or as [R], become codes such as {R}. */
export function cleanText(text: string | null | undefined): string | null {
  if (!text) return null
  const clean = text
    .replace(
      /<span class="energy-symbol (\w+)"[^>]*>[^<]*<\/span>/g,
      (_match, type: string) => `{${ENERGY_CODES[type] ?? type}}`,
    )
    .replace(/<br\s*\/?>|<\/p>\s*<p>/g, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(BRACKET_CODE, '{$1}')
    .replace(TYPE_ICONS, (types) => types.replace(TYPE_NAME, (type) => `{${ENERGY_CODES[type]}}`))
    .trim()
  return clean || null
}

/** Card text for searching: codes such as {R} become the words people type. */
export function searchText(text: string): string {
  return text.replace(/\{(\w)\}/g, (match, code: string) => {
    const type = Object.keys(ENERGY_CODES).find((name) => ENERGY_CODES[name] === code)
    return type ? ` ${type} ` : match
  })
}

export function cleanMark(mark: string | null | undefined): string | null {
  const clean = mark?.trim().toUpperCase()
  return clean && clean !== 'NONE' ? clean : null
}

export function cleanStage(stage: string | null | undefined): string | null {
  return stage?.replace(/^Stage\s*(\d)$/, 'Stage $1') || null
}

/** Weakness is written both as "x2" and "×2". */
export function cleanModifier(value: string | null | undefined): string | null {
  return value?.trim().replace(/^x/i, '×').replace(/^−/, '-') || null
}

/** Splits damage such as "70×" into a number and a symbol. Unreadable text is kept as the symbol. */
export function parseDamage(raw: string | number | null | undefined): {
  damage: number | null
  damageSymbol: string | null
} {
  const text = String(raw ?? '').trim()
  if (!text) return { damage: null, damageSymbol: null }
  const match = /^(\d+)\s*([+×x\-−])?$/.exec(text)
  if (!match) return { damage: null, damageSymbol: text }
  const symbol = match[2]?.replace('x', '×').replace('−', '-') ?? null
  return { damage: Number(match[1]), damageSymbol: symbol }
}
