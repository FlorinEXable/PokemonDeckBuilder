import { ENERGY_CODES } from '../cards/normalize'
import { DAMAGE_PER_COUNTER } from '../damage'
import type { BoardView, PokemonView, Source } from './view'

/**
 * Reads what a card text does to damage, HP, Weakness, Abilities, Energy and attack costs. The rules
 * follow the wording and not the card, so they also work for new cards. A sentence that no rule
 * recognises completely is left over, and the board then says that it is not counted.
 */

/** Where a text is: the card it is on, and whose it is. */
export interface Place {
  view: BoardView
  source: Source
}

export type Test = (pokemon: PokemonView) => boolean
type Condition = (place: Place) => boolean
type Count = (place: Place) => number
/** Which Pokémon an effect is about, seen from the card with the text. */
export type Scope = (pokemon: PokemonView, place: Place) => boolean

export type Effect = (
  | {
      kind: 'attacker'
      by: Scope
      /** Null when it also counts for damage to the Bench. Otherwise only for the Active Pokémon. */
      to: Test | null
      amount: Count
    }
  | { kind: 'target'; on: Scope; from: Test; amount: number }
  | {
      kind: 'prevents'
      on: Scope
      from: Test
      damage: boolean
      /** Also the damage counters that an attack places. */
      effects: boolean
      /** Only damage of at least this much. */
      atLeast: number
    }
  | { kind: 'hp'; on: Scope; amount: Count }
  | { kind: 'weakness'; on: Scope; type: string }
  | { kind: 'weakness times'; value: string }
  | { kind: 'types'; types: string[] }
  /** `only` is for the texts of the Abilities that it removes. Null when it removes all of them. */
  | { kind: 'no abilities'; on: Scope; except: string | null; only: RegExp | null }
  | { kind: 'no tools' }
  /** What the Special Energy itself provides, one list of possible types per Energy. */
  | { kind: 'provides'; energy: string[][] }
  /** Each Basic Energy of this type provides two. */
  | { kind: 'double energy'; on: Scope; type: string }
  | { kind: 'cost'; by: Scope; attack: string | null; change: CostChange }
  /** With full HP, damage leaves 10 HP. */
  | { kind: 'survives'; on: Scope }
  /** A coin decides, so the user is told. */
  | { kind: 'coin'; on: Scope; heads: 'prevents' | 'survives' }
  | { kind: 'ignores target effects'; by: Scope }
  | { kind: 'cannot attack'; by: Scope }
  /** The Pokémon can use the attack printed on the Tool. */
  | { kind: 'gives attack'; by: Scope }
  | { kind: 'first turn'; by: Scope }
  | { kind: 'attacks twice'; by: Scope }
  | { kind: 'attacks of the Bench'; by: Scope }
  | { kind: 'earlier attacks'; by: Scope }
) & {
  /** All must be true. */
  when: Condition[]
  /** Whether it ends with the turn in which the card was played. */
  thisTurn: boolean
}

export type CostChange =
  | { kind: 'more' | 'less'; colorless: Count }
  /** Energy of any type. */
  | { kind: 'any less'; count: number }
  | { kind: 'ignore'; colorlessOnly: boolean }
  | { kind: 'becomes'; cost: string[] }

export type TextKind = 'ability' | 'tool' | 'energy' | 'stadium' | 'played' | 'pokemon'

export interface ReadText {
  effects: Effect[]
  /** Whether more copies on one side do no more than one. */
  unique: boolean
  /** The sentences that no rule recognises. Null when there are none. */
  rest: string | null
}

type NewEffect<T = Effect> = T extends Effect ? Omit<T, 'when' | 'thisTurn'> : never

export const TYPES = new Map(
  Object.entries(ENERGY_CODES).map(([type, code]) => [`{${code}}`, type]),
)
/** Fairy Energy no longer exists, but some older cards ask for it. */
const EVERY_TYPE = [...TYPES.values()]

const readCache = new Map<string, ReadText>()

/** The same text always gives the same result. */
export function readText(text: string, kind: TextKind): ReadText {
  const key = `${kind} ${text}`
  const known = readCache.get(key)
  if (known) return known
  const read = readSentences(text, kind)
  readCache.set(key, read)
  return read
}

function readSentences(text: string, kind: TextKind): ReadText {
  const effects: Effect[] = []
  const rest: string[] = []
  let unique = false
  /** Whether the user must do something first, so that later sentences may not have happened. */
  let optional = false
  const clean = tidy(text)
  // Nobody knows which one was chosen.
  if (/^Choose 1:/m.test(clean) && !splitSentences(clean).every(isHarmless)) {
    return { effects, unique, rest: text }
  }
  for (const sentence of splitSentences(clean)) {
    if (/^The effect of .+ doesn't stack\.$/.test(sentence)) {
      unique = true
      continue
    }
    if (COIN_RESULT.test(sentence) && effects.at(-1)?.kind === 'coin') continue
    const found = optional ? null : readSentence(sentence, kind)
    if (found) effects.push(...found)
    else if (!isHarmless(sentence)) rest.push(sentence)
    optional ||= /\byou may\b|^As often as|^You must|^Flip /.test(sentence)
  }
  return { effects, unique, rest: rest.length ? rest.join(' ') : null }
}

/** One spelling, without the reminders that repeat a rule. */
export const tidy = (text: string) =>
  text
    .replace(/’/g, "'")
    .replace(/−/g, '-')
    .replace(' (Apply Weakness as ×2.)', '')
    .replace(/\s*\([A-Z](?:(?!Weakness)[^)])*[.!]\)/g, '')
    .replace(/\s*\(Pokémon ex, Pokémon V, etc\. have Rule Boxes\)/g, '')

export const splitSentences = (text: string) =>
  text
    .split(/\n|(?<=[.:]) (?=[A-Z])/)
    .map((sentence) => sentence.replace(/^•\s*/, '').trim())
    .filter(Boolean)

// --- Which Pokémon ---

const OWNER = /^((?:[A-Z][\w.é]* )*[A-Z][\w.é]*'s) /
const CARD_NAME = /^[A-Z][\wé'’.-]*(?: [A-Z][\wé'’.-]*)*(?: ex)?$/
const every =
  (tests: readonly Test[]): Test =>
  (pokemon) =>
    tests.every((test) => test(pokemon))

/** The Energy that can be of a type. A card that provides every type counts for each of them. */
const energyOf = ({ energy }: PokemonView, type: string | undefined) =>
  type ? energy.filter((types) => types.includes(type)).length : energy.length
/** With the apostrophe that the rules use. */
export const plain = (name: string) => name.replace(/’/g, "'")
const sameName = (name: string) => (pokemon: PokemonView) => plain(pokemon.name) === name
/** Null when the card data has no HP. */
export const hpLeft = ({ hp, pokemon }: PokemonView) =>
  hp === null ? null : hp - pokemon.counters * DAMAGE_PER_COUNTER
const isEx = ({ tags }: PokemonView) => tags.includes('ex')
const isV = ({ name }: PokemonView) => / V(?:MAX|STAR)?$/.test(name)

/** What follows the kind of Pokémon, such as "that have an Ability". */
const SUFFIXES: [RegExp, (match: RegExpExecArray) => Test | null][] = [
  [
    /,? except (?:for )?(?:any )?(.+?),?$/,
    ([, name]) => {
      const test = readPokemon(name!)
      return test && ((pokemon) => !test(pokemon))
    },
  ],
  [
    / that (?:has|have) (?:any )?(?:(\{\w\}) )?Energy attached$/,
    ([, code]) =>
      (pokemon) =>
        code ? energyOf(pokemon, TYPES.get(code)) > 0 : pokemon.pokemon.energy.length > 0,
  ],
  [
    / that (?:has|have) any Special Energy attached$/,
    () =>
      ({ hasSpecialEnergy }) =>
        hasSpecialEnergy,
  ],
  [
    / that (?:has|have) (\d+) or (less|fewer|more) Energy attached$/,
    ([, count, more]) =>
      ({ energy }) =>
        more === 'more' ? energy.length >= Number(count) : energy.length <= Number(count),
  ],
  [
    / that (?:has|have) a Pokémon Tool attached$/,
    () =>
      ({ pokemon }) =>
        pokemon.tools.length > 0,
  ],
  [
    / that (?:has|have) an Ability$/,
    () =>
      ({ abilities }) =>
        abilities.length > 0,
  ],
  [
    / that (?:doesn't|don't) have a Rule Box$/,
    () =>
      ({ tags }) =>
        !tags.includes('Rule Box'),
  ],
  [
    / with a Rule Box$/,
    () =>
      ({ tags }) =>
        tags.includes('Rule Box'),
  ],
  [
    / that (?:has|have) (any|exactly \d+) damage counters on (?:it|them)$/,
    ([, count]) =>
      ({ pokemon: { counters } }) =>
        count === 'any' ? counters > 0 : counters === Number(count!.slice('exactly '.length)),
  ],
  [
    / that (?:has|have) (\d+) HP or less remaining$/,
    ([, most]) =>
      (pokemon) => {
        const left = hpLeft(pokemon)
        return left !== null && left <= Number(most)
      },
  ],
  [
    / that (?:has|have) a maximum HP of (\d+)$/,
    ([, hp]) =>
      (pokemon) =>
        pokemon.hp === Number(hp),
  ],
  [
    / that (?:has|have) the ([^.]+?) attack$/,
    ([, name]) =>
      ({ card }) =>
        !!card?.attacks.some((attack) => plain(attack.name) === name),
  ],
  [
    / that (?:has|have) "([^"]+)"(?: or "([^"]+)")? in (?:its|their) names?$/,
    ([, ...parts]) =>
      ({ name }) =>
        parts.some((part) => part !== undefined && plain(name).includes(part)),
  ],
]

/** Reads words such as "Basic {C} Pokémon" or "Pokémon ex and Pokémon V". Null when it cannot. */
export function readPokemon(words: string): Test | null {
  const text = words.replace(/ in play\b/, '')
  for (const [pattern, read] of SUFFIXES) {
    const match = pattern.exec(text)
    if (!match) continue
    const kind = readPokemon(text.slice(0, match.index))
    const suffix = read(match)
    return kind && suffix && every([kind, suffix])
  }
  const types = /^((?:\{\w\},? (?:or )?)+\{\w\}) Pokémon$/.exec(text)
  if (types) {
    const all = [...types[1]!.matchAll(/\{\w\}/g)].map(([code]) => TYPES.get(code)!)
    return (pokemon) => pokemon.types.some((type) => all.includes(type))
  }
  // Two kinds, or two names such as "Pikachu and Pikachu ex".
  const parts = text.split(
    text.includes('Pokémon') ? / and (?:Active |Benched )?(?=.*Pokémon)/ : ' and ',
  )
  if (parts.length > 1) {
    const all = parts.map(readPokemon)
    if (!all.every((test) => test !== null)) return null
    return (pokemon) => all.some((test) => test(pokemon))
  }
  return readKind(text)
}

const KINDS: [RegExp, (match: RegExpExecArray) => Test][] = [
  [
    /^(Basic|Stage 1|Stage 2) /,
    ([, name]) =>
      ({ stage }) =>
        stage === name,
  ],
  [
    /^(?:Evolution|evolved) /,
    () =>
      ({ stage }) =>
        stage !== null && stage !== 'Basic',
  ],
  [
    /^(Tera|Ancient|Future) /,
    ([, tag]) =>
      ({ tags }) =>
        tags.includes(tag!),
  ],
  [
    /^Mega Evolution /,
    () =>
      ({ tags }) =>
        tags.includes('Mega'),
  ],
  [
    /^(Poisoned|Burned|Asleep|Paralyzed|Confused) /,
    ([, name]) =>
      ({ pokemon }) =>
        pokemon.conditions.some((condition) => condition === name),
  ],
  [
    /^(\{\w\}) /,
    ([, code]) =>
      ({ types }) =>
        types.includes(TYPES.get(code!) ?? ''),
  ],
  [
    OWNER,
    ([, owner]) =>
      ({ name }) =>
        name.replace(/’/g, "'").startsWith(`${owner} `),
  ],
]

function readKind(text: string): Test | null {
  const tests: Test[] = []
  let left = text
  for (;;) {
    if (left === 'Pokémon') return every(tests)
    if (left === 'Pokémon ex') return every([...tests, isEx])
    if (left === 'Pokémon V') return every([...tests, isV])
    // A name such as "Mega Floette ex" has no word for a kind.
    const next = left.includes('Pokémon') && KINDS.find(([pattern]) => pattern.test(left))
    if (!next) break
    const match = next[0].exec(left)!
    tests.push(next[1](match))
    left = left.slice(match[0].length)
  }
  return !left.includes('Pokémon') && CARD_NAME.test(left)
    ? every([...tests, sameName(left)])
    : null
}

const isHolder: Scope = (pokemon, { source }) => pokemon === source.holder

/** Reads whose Pokémon an effect is about, such as "all of your {M} Pokémon". */
export function readScope(words: string): Scope | null {
  if (/^(?:this Pokémon|it)$/i.test(words)) return isHolder
  const holder = /^the (.+) this card is attached to$/i.exec(words)
  if (holder) {
    const test = readPokemon(holder[1]!)
    return test && ((pokemon, place) => isHolder(pokemon, place) && test(pokemon))
  }
  const both = / \(both yours and your opponent's\)/.test(words)
  const text = words
    .replace(" (both yours and your opponent's)", '')
    .replace(/^(?:all of|each of|each) /i, '')
  const match = /^(your opponent's |your )?(Active |Benched )?(.+)$/i.exec(text)!
  const [, owner, spot, kind] = match
  // Without one of them, nobody knows whose Pokémon it means.
  if (both === (owner !== undefined)) return null
  const test = readPokemon(kind!)
  if (!test) return null
  const own = owner?.toLowerCase() === 'your '
  return (pokemon, { source }) =>
    (both || (pokemon.side === source.side) === own) &&
    (!spot || pokemon.isActive === (spot === 'Active ')) &&
    test(pokemon)
}

// --- Conditions ---

export const ownSide = ({ view, source }: Place) => view.board.sides[source.side!]
export const otherPlayer = ({ view, source }: Place) =>
  view.board.sides[source.side === 'you' ? 'opponent' : 'you']
const inPlay = ({ view, source }: Place, own: boolean) =>
  view.pokemon.filter(({ side }) => (side === source.side) === own)
/** From the 6 Prize cards of a game. */
const prizesTaken = (place: Place) => Math.max(0, 6 - otherPlayer(place).prizes)

const CONDITIONS: [RegExp, (match: RegExpExecArray) => Condition | null][] = [
  [
    /^this Pokémon is in the Active Spot$/,
    () =>
      ({ source }) =>
        !!source.holder?.isActive,
  ],
  [
    /^this Pokémon is on your Bench$/,
    () =>
      ({ source }) =>
        !!source.holder && !source.holder.isActive,
  ],
  [/^this Pokémon is in play$/, () => () => true],
  [
    /^the (.+) this card is attached to is on your Bench$/,
    ([, words]) => {
      const test = readPokemon(words!)
      return test && (({ source: { holder } }) => !!holder && !holder.isActive && test(holder))
    },
  ],
  [
    /^this Pokémon has full HP$/,
    () =>
      ({ source }) =>
        source.holder?.pokemon.counters === 0,
  ],
  [
    /^this Pokémon has any (Special |\{\w\} )?Energy attached$/,
    ([, kind]) => {
      const test = readPokemon(`Pokémon that has any ${kind ?? ''}Energy attached`)
      return test && (({ source: { holder } }) => !!holder && test(holder))
    },
  ],
  [
    /^this Pokémon has (\d+) or more (\{\w\}) Energy attached$/,
    ([, count, code]) =>
      ({ source: { holder } }) =>
        !!holder && energyOf(holder, TYPES.get(code!)) >= Number(count),
  ],
  [
    /^this Pokémon has (\d+) or more damage counters on it$/,
    ([, count]) =>
      ({ source }) =>
        (source.holder?.pokemon.counters ?? 0) >= Number(count),
  ],
  [
    /^this Pokémon has an? ([A-Z][\w ]+) attached$/,
    ([, name]) =>
      name === 'Pokémon Tool'
        ? null
        : ({ source }) => !!source.holder?.pokemon.tools.some((tool) => tool.name === name),
  ],
  [
    /^(?:the Pokémon this card is attached to|this card is attached to an?|this card is attached to) (.+)$/,
    ([sentence, words]) => {
      if (!sentence.startsWith('the ')) {
        const test = readPokemon(words!)
        return test && (({ source: { holder } }) => !!holder && test(holder))
      }
      const not = /^isn't an? (.+)$/.exec(words!)
      const test = not
        ? readPokemon(not[1]!)
        : words === "doesn't have a Rule Box" && readPokemon('Pokémon with a Rule Box')
      return test ? ({ source: { holder } }) => !!holder && !test(holder) : null
    },
  ],
  [
    /^you have at least (\d+) other (.+) in play$/,
    ([, count, words]) => {
      const test = readPokemon(words!)
      return (
        test &&
        ((place) =>
          inPlay(place, true).filter((pokemon) => pokemon !== place.source.holder && test(pokemon))
            .length >= Number(count))
      )
    },
  ],
  [
    /^you have (\d+) or more (.+) in play$/,
    ([, count, words]) => {
      const test = readPokemon(words!)
      return test && ((place) => inPlay(place, true).filter(test).length >= Number(count))
    },
  ],
  [
    /^(you have|your opponent has) any (.+) in play$/,
    ([, who, words]) => {
      const test = readPokemon(words!)
      return test && ((place) => inPlay(place, who === 'you have').some(test))
    },
  ],
  [
    /^your opponent has no (.+) or (.+) in play$/,
    ([, first, second]) => {
      const test = readPokemon(`${first} and ${second}`)
      return test && ((place) => !inPlay(place, false).some(test))
    },
  ],
  [
    /^you have ([A-Z].+) in play$/,
    ([, words]) => {
      const names = words!.split(/, and |, | and /)
      if (!names.every((name) => CARD_NAME.test(name))) return null
      return (place) => names.every((name) => inPlay(place, true).some(sameName(name)))
    },
  ],
  [
    /^you have (\d+) or more cards in your hand$/,
    ([, count]) =>
      (place) =>
        ownSide(place).hand >= Number(count),
  ],
  [
    /^you have the same number of cards in your hand as your opponent$/,
    () => (place) => ownSide(place).hand === otherPlayer(place).hand,
  ],
  [
    /^your opponent has exactly (\d+) cards in their hand$/,
    ([, count]) =>
      (place) =>
        otherPlayer(place).hand === Number(count),
  ],
  [
    /^you have more Prize cards remaining than your opponent$/,
    () => (place) => ownSide(place).prizes > otherPlayer(place).prizes,
  ],
  [
    /^your opponent has any cards in their discard pile that have "(.+)" in the name$/,
    ([, name]) =>
      (place) =>
        otherPlayer(place).discard.some((card) => card.name.includes(name!)),
  ],
  [
    /^([A-Z][\w' ]+) is in play$/,
    ([, name]) =>
      ({ view }) =>
        view.board.stadium?.name.replace(/’/g, "'") === name,
  ],
]

export function readCondition(text: string): Condition | null {
  for (const [pattern, read] of CONDITIONS) {
    const match = pattern.exec(text)
    const condition = match && read(match)
    if (condition) return condition
  }
  return null
}

/** What comes after "for each". */
export function readCount(text: string): Count | null {
  if (text === 'Prize card your opponent has taken') return prizesTaken
  if (text === "of your opponent's Benched Pokémon")
    return (place) => otherPlayer(place).bench.length
  const energy = /^(\{\w\}) Energy attached to it$/.exec(text)
  if (energy) {
    const type = TYPES.get(energy[1]!)
    return ({ source: { holder } }) => (holder ? energyOf(holder, type) : 0)
  }
  const discarded = /^([A-Z][\w' ]*) card in your discard pile$/.exec(text)
  if (discarded) {
    return (place) => ownSide(place).discard.filter(({ name }) => name === discarded[1]).length
  }
  return null
}

/** The amount, or that amount for each thing counted. */
function times(amount: number, each: string | undefined): Count | null {
  if (!each) return () => amount
  const count = readCount(each)
  return count && ((place) => amount * count(place))
}

// --- Effects ---

export const readCost = (codes: string) =>
  [...codes.matchAll(/\{\w\}/g)].map(([code]) => TYPES.get(code)!)

/** "If you use this Ability, this Pokémon is Knocked Out." */
const KNOCKS_OUT_ITSELF = /\bIf you [^.]+, this Pokémon is Knocked Out\./

/** Without the full stop. Each rule covers the whole text it gets, or gives null. */
const RULES: [RegExp, (match: RegExpExecArray) => (NewEffect | null)[]][] = [
  [
    /^(?:attacks used by (.+?)|the attacks (it) uses) (?:cost ((?:\{C\})+) less and )?do (\d+) (more|less) damage(?: to (?:your|the) opponent's Active (.+?))?(?: for each (.+?))? \(before applying Weakness and Resistance\)$/i,
    ([, words, it, cost, number, more, target, each]) => {
      const by = readScope((words ?? it)!)
      const to = target === undefined ? null : readPokemon(target)
      const amount = times(Number(number) * (more === 'more' ? 1 : -1), each)
      if (!by || !amount || (target !== undefined && !to)) return [null]
      const count = cost && readCost(cost).length
      return [
        { kind: 'attacker', by, to, amount },
        ...(count ? [costChange(by, { kind: 'less', colorless: () => count })] : []),
      ]
    },
  ],
  [
    /^(.+?) takes? (\d+) less damage from attacks(?: from (?:your|the) opponent's (.+?))? \(after applying Weakness and Resistance\)$/i,
    ([, words, amount, attacker]) => [takesLess(readScope(words!), attacker, amount!)],
  ],
  [
    /^(the .+ this card is attached to) is damaged by an attack from your opponent's (.+), it takes (\d+) less damage \(after applying Weakness and Resistance\), and discard this card$/,
    ([, words, attacker, amount]) => [takesLess(readScope(words!), attacker, amount!)],
  ],
  [
    /^(.+?) gets? ([+-]\d+) HP(?: for each (.+))?$/i,
    ([, words, number, each]) => {
      const on = readScope(words!)
      const amount = times(Number(number), each)
      return [on && amount && { kind: 'hp', on, amount }]
    },
  ],
  [
    /^prevent all damage done to (.+?) by attacks from (?:your|the) opponent's (.+?)(?: if that damage is (\d+) or more)?$/i,
    ([, words, attacker, atLeast]) => [prevents(words!, attacker!, true, false, atLeast)],
  ],
  [
    /^prevent all damage from (and effects of )?attacks from (?:your|the) opponent's (.+?) done to (.+)$/i,
    ([, effects, attacker, words]) => [prevents(words!, attacker!, true, !!effects)],
  ],
  [
    /^prevent all damage from (and effects of )?attacks done to (.+?) by (?:your|the) opponent's (.+)$/i,
    ([, effects, words, attacker]) => [prevents(words!, attacker!, true, !!effects)],
  ],
  [
    /^prevent all effects of attacks used by your opponent's (.+?) done to (.+)$/i,
    ([, attacker, words]) => [prevents(words!, attacker!, false, true)],
  ],
  [
    /^prevent all damage counters from being placed on (.+) by effects of attacks and Abilities from the opponent's Pokémon$/i,
    ([, words]) => [prevents(words!, 'Pokémon', false, true)],
  ],
  [
    /^(.+?) ha(?:s|ve) no Abilities(?:, except for (.+))?$/i,
    ([, words, except]) => {
      const pokemon = except?.includes('Pokémon') ? except : undefined
      const on = readScope(words!)
      const spared = pokemon && readPokemon(pokemon)
      if (!on || (pokemon && !spared)) return [null]
      return [
        {
          kind: 'no abilities',
          on: spared ? (other, place) => on(other, place) && !spared(other) : on,
          except: pokemon ? null : (except ?? null),
          only: null,
        },
      ]
    },
  ],
  [
    /^(Pokémon in play \(both yours and your opponent's\)) lose (?:all Abilities that require those Pokémon to be Knocked Out|any Ability that requires the Pokémon using it to Knock Out itself)$/,
    ([, words]) => {
      const on = readScope(words!)
      return [on && { kind: 'no abilities', on, except: null, only: KNOCKS_OUT_ITSELF }]
    },
  ],
  [
    /^Pokémon Tools attached to each Pokémon \(both yours and your opponent's\) have no effect$/,
    () => [{ kind: 'no tools' }],
  ],
  [
    /^The Weakness of (.+?)(?: in play)? is now (\{\w\})$/,
    ([, words, code]) => {
      const on = readScope(words!)
      return [on && { kind: 'weakness', on, type: TYPES.get(code!)! }]
    },
  ],
  [
    /^apply Weakness for both Active Pokémon as (×\d)$/,
    ([, value]) => [{ kind: 'weakness times', value: value! }],
  ],
  [
    /^it is (\{\w\}) and (\{\w\}) type$/,
    ([, first, second]) => [{ kind: 'types', types: [TYPES.get(first!)!, TYPES.get(second!)!] }],
  ],
  [
    /^(?:it|this card) provides ((?:\{\w\})+) Energy(?: instead)?$/,
    ([, codes]) => [{ kind: 'provides', energy: readCost(codes!).map((type) => [type]) }],
  ],
  [
    /^(?:it|this card) provides every type of Energy but provides only (\d) Energy at a time$/,
    ([, count]) => [
      { kind: 'provides', energy: Array.from({ length: Number(count) }, () => EVERY_TYPE) },
    ],
  ],
  [
    /^it provides (\d) in any combination of (\{\w\}) Energy and (\{\w\}) Energy$/,
    ([, count, first, second]) => [
      {
        kind: 'provides',
        energy: Array.from({ length: Number(count) }, () => readCost(`${first}${second}`)),
      },
    ],
  ],
  [
    /^Each Basic (\{\w\}) Energy attached to (.+) provides (\{\w\})(\{\w\}) Energy$/,
    ([, basic, words, first, second]) => {
      const on = readScope(words!)
      if (!on || basic !== first || basic !== second) return [null]
      return [{ kind: 'double energy', on, type: TYPES.get(basic!)! }]
    },
  ],
  [
    /^(?:([Aa]ttacks)|([A-Z][\w' -]*)) used by (.+?) costs? ((?:\{C\})+) (more|less)(?: for each (.+))?$/,
    ([, all, attack, words, codes, more, each]) => {
      const by = readScope(words!)
      const colorless = times(readCost(codes!).length, each)
      if (!by || !colorless) return [null]
      return [costChange(by, { kind: more as 'more' | 'less', colorless }, all ? null : attack)]
    },
  ],
  [
    /^When (the .+ this card is attached to) uses an attack, that attack costs (\d) Energy less$/,
    ([, words, count]) => {
      const by = readScope(words!)
      return [by && costChange(by, { kind: 'any less', count: Number(count) })]
    },
  ],
  [
    /^ignore all \{C\} Energy in the costs of attacks used by this Pokémon$/,
    () => [costChange(isHolder, { kind: 'ignore', colorlessOnly: true })],
  ],
  [
    /^ignore all Energy in the cost of (.+) used by this Pokémon$/,
    ([, attack]) => [costChange(isHolder, { kind: 'ignore', colorlessOnly: false }, attack)],
  ],
  [
    /^this Pokémon can use the (.+) attack for ((?:\{\w\})+)$/,
    ([, attack, codes]) => [
      costChange(isHolder, { kind: 'becomes', cost: readCost(codes!) }, attack),
    ],
  ],
  [
    /^(this Pokémon|the .+ this card is attached to) has full HP and would be Knocked Out by damage from an attack(?: from your opponent's Pokémon)?, it is not Knocked Out, and its remaining HP becomes 10$/,
    ([, words]) => {
      const on = readScope(words!)
      return [on && { kind: 'survives', on }]
    },
  ],
  [
    /^this Pokémon would be Knocked Out by damage from an attack, flip a coin$/,
    () => [{ kind: 'coin', on: isHolder, heads: 'survives' }],
  ],
  [
    /^any damage is done to this Pokémon by attacks, flip a coin$/,
    () => [{ kind: 'coin', on: isHolder, heads: 'prevents' }],
  ],
  [
    /^Damage from attacks used by this Pokémon isn't affected by any effects on your opponent's Active Pokémon$/,
    () => [{ kind: 'ignores target effects', by: isHolder }],
  ],
  [
    /^(The .+ this card is attached to) can use the attack on this card$/,
    ([, words]) => {
      const by = readScope(words!)
      return [by && { kind: 'gives attack', by }]
    },
  ],
  [/^this Pokémon can't attack$/, () => [{ kind: 'cannot attack', by: isHolder }]],
  [
    /^you go first, this Pokémon can use attacks during your first turn$/,
    () => [{ kind: 'first turn', by: isHolder }],
  ],
  [
    /^this Pokémon may use an attack it has twice$/,
    () => [{ kind: 'attacks twice', by: isHolder }],
  ],
  [
    /^This Pokémon can use the attacks of any of your Benched Pokémon$/,
    () => [{ kind: 'attacks of the Bench', by: isHolder }],
  ],
  [
    /^(Each of your evolved Pokémon) can use any attack from its previous Evolutions$/,
    ([, words]) => {
      const by = readScope(words!)
      return [by && { kind: 'earlier attacks', by }]
    },
  ],
]

function costChange(by: Scope, change: CostChange, attack?: string | null): NewEffect {
  return { kind: 'cost', by, attack: attack ?? null, change }
}

function takesLess(on: Scope | null, attacker: string | undefined, amount: string) {
  const from = readPokemon(attacker ?? 'Pokémon')
  return on && from && { kind: 'target' as const, on, from, amount: -Number(amount) }
}

function prevents(
  words: string,
  attacker: string,
  damage: boolean,
  effects: boolean,
  atLeast?: string,
): NewEffect | null {
  const on = readScope(words)
  const from = readPokemon(attacker)
  return (
    on && from && { kind: 'prevents', on, from, damage, effects, atLeast: Number(atLeast ?? 0) }
  )
}

/** Null when no rule recognises all of it. */
function readEffect(text: string): Effect[] | null {
  for (const [pattern, read] of RULES) {
    const match = pattern.exec(text)
    if (!match) continue
    const effects = read(match)
    if (effects.every((effect) => effect !== null)) {
      return effects.map((effect) => ({ ...effect, when: [], thisTurn: false }))
    }
  }
  const [first, second, ...more] = text.split(/, and (?=the attacks it uses )/)
  const parts = second && !more.length ? [readEffect(first!), readEffect(second)] : []
  return parts[0] && parts[1] ? [...parts[0], ...parts[1]] : null
}

function readSentence(sentence: string, kind: TextKind): Effect[] | null {
  const text = sentence.replace(/\.$/, '')
  if (kind === 'played') {
    // Everything else that it does is over once it is played.
    const match = /^During (this turn|your opponent's next turn), (.+)$/.exec(text)
    const effects = match && readEffect(match[2]!)
    return effects && effects.map((effect) => ({ ...effect, thisTurn: match[1] === 'this turn' }))
  }
  const effects = readEffect(text) ?? readUnless(text) ?? readConditional(text)
  // A Stadium belongs to nobody, so "your" would have no meaning.
  return kind === 'stadium' && /\b(?:your|you)\b/.test(text.replace(/\(both .+?\)|opponent's/g, ''))
    ? null
    : effects
}

function readUnless(text: string): Effect[] | null {
  const match = /^This Pokémon can't (?:attack|use attacks) unless (.+)$/.exec(text)
  const condition = match && readCondition(match[1]!)
  const effects = condition && readEffect("this Pokémon can't attack")
  return effects && effects.map((effect) => ({ ...effect, when: [(place) => !condition(place)] }))
}

function readConditional(text: string): Effect[] | null {
  const start = /^(?:If|As long as) /.exec(text)?.[0]
  if (!start) return null
  const body = text.slice(start.length)
  const whole = readEffect(body)
  if (whole) return whole
  // "This Pokémon has any Energy attached and is damaged by an attack, flip a coin".
  const damaged = /^(.+) and is damaged by an attack, flip a coin$/.exec(body)
  if (damaged)
    return withCondition(damaged[1]!, 'any damage is done to this Pokémon by attacks, flip a coin')
  // The condition can have commas too.
  for (let comma = body.indexOf(', '); comma >= 0; comma = body.indexOf(', ', comma + 1)) {
    const effects = withCondition(body.slice(0, comma), body.slice(comma + 2))
    if (effects) return effects
  }
  return null
}

function withCondition(condition: string, effect: string): Effect[] | null {
  const when = readCondition(condition)
  const effects = when && readEffect(effect)
  return effects && effects.map((found) => ({ ...found, when: [when] }))
}

// --- Sentences that never change damage ---

/** Something that happens after the damage, or instead of being Knocked Out later. */
const AFTER_DAMAGE =
  /\b(?:damaged by|damage from) an attack\b.*?(?: \(even if [^)]*\))?, (?:and if you have [^,]+, )?(?:draw|search|put|place|move|discard|take|you may put|flip a coin|(?:that player|your opponent) (?:takes|can't take)|the Attacking Pokémon is now)\b/

/** What a coin does that a rule recognised. Without that rule, nobody is told about the coin. */
const COIN_RESULT =
  /^If heads, (?:prevent that damage|this Pokémon is not Knocked Out, and its remaining HP becomes 10)\.$/

const HARMLESS: readonly RegExp[] = [
  /^If heads, the Attacking Pokémon is Knocked Out\.$/,
  /^You may also use this Ability if this Pokémon .+ is Knocked Out by damage from an attack from your opponent's Pokémon\.$/,
  /^If the first attack Knocks Out your opponent's Active Pokémon, you may attack again\b[^.]*\.$/,
  /^This effect of your .+ can't be applied more than once per game\.$/,
  /^(?:If|During your opponent's turn, if) this (?:card|Pokémon) is discarded (?:from your deck )?by an effect of an? attack\b[^.]+, (?:attach|put|discard) [^.]+\.$/,
  /^(?:As long as this Pokémon is in the Active Spot, w|W)henever your opponent plays an? [^,]+ from their hand, prevent all effects of that card done to [^.]+\.$/,
  /^During Pokémon Checkup, (?:if this Pokémon is in the Active Spot, )?(?:put|place) \d+ (?:more )?damage counters? on [^.]+\.$/,
  /^Once during your turn, after you flip any coins for an attack of [^.]+ begin flipping those coins again\.$/,
  /^Put this Pokémon into play only with the effect of [^.]+\.$/,
  /^Play this card as if it were a \d+-HP Basic \{C\} Pokémon\.$/,
  /^If this card is in your hand when you are setting up to play, you may put it [^.]+ as if it were a \d+-HP Basic \{C\} Pokémon\.$/,
  /^Your turn ends\.$/,
  /^Choose 1(?: or both)?:$/,
]

/** Words that say what a player does or may not do. The user puts the result on the board. */
const ACTION =
  /\b(?:draws?|drew|search|shuffles?|reveals?|look|switch(?:ed)?|attach(?:ed)?|moves?|moved|puts?|place|discards?|heals?|healed|healing|flips?|evolves?|devolved?|choose|count|retreats?|plays?|use|recovers?|affected|takes?|remain|returns?|asks?|tell|guesse[sd]|guessed|make|turn ends|Asleep|Confused|Burned|Poisoned)\b/i
/** Phrases with a word of RISK that say nothing about damage, HP, Abilities or Energy. */
const SAFE: readonly RegExp[] = [
  /\bdamage counters?\b/gi,
  /\bheal(?:s|ed)? (?:any |all |\d+ (?:more )?)?damage\b/gi,
  /\bamount of damage healed\b/g,
  /\b(?:remaining HP is )?\d+ (?:HP )?or less(?: HP)?(?: remaining)?/g,
  /\bRetreat Costs?\b/g,
  /\b(?:use|uses|using) (?:this Ability|more than 1 [^.]*?\bAbility\b)(?: that has "[^"]+" in its name)?/g,
  /^If this Ability goes away\b/g,
  /\bhas the [\w ]+ Ability\b/g,
  /\bthat has an Ability from their hand\b/g,
  /\bthat has no Abilities and evolves\b/g,
  /\bany other effects remain\b/g,
  /\(after your attack\)/g,
  /\bthe Attacking Pokémon\b/g,
  /\bhas Weakness to your opponent's Active Pokémon's type\b/g,
  /\bof different types\b/g,
  /\bguess(?:es|ed) that Pokémon's HP\b/g,
]
const RISK =
  /attack|damage|\bHP\b|Weakness|Resistance|\bcosts?\b|provid|Abilit|\beffects?\b|\btypes?\b|prevent|double|twice|\bcounts? as\b/i

export function isHarmless(sentence: string): boolean {
  if (HARMLESS.some((pattern) => pattern.test(sentence))) return true
  const after = AFTER_DAMAGE.test(sentence)
  // Healing twice as much is no damage.
  const text = SAFE.reduce(
    (left, pattern) => left.replace(pattern, ' '),
    // The rest of the sentence can still matter, such as "it gets +100 HP, and if it is Knocked Out".
    sentence.replace(AFTER_DAMAGE, ' '),
  ).replace(/^(Whenever a Pokémon .* is healed, )double the\s/, '$1')
  return !RISK.test(text) && (after || ACTION.test(sentence) || /\bRetreat Cost\b/.test(sentence))
}
