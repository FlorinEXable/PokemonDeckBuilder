import type { Attack, Card } from '../../shared/cards'
import { basicEnergyType } from '../cards/normalize'
import { DAMAGE_PER_COUNTER, formatDamage } from '../damage'
import {
  hpLeft,
  isHarmless,
  otherPlayer,
  ownSide,
  plain,
  readCondition,
  readCost,
  readCount,
  readPokemon,
  readScope,
  splitSentences,
  tidy,
  TYPES,
  type Place,
  type Test,
} from './effects'
import {
  findPokemon,
  moveToActive,
  otherSide,
  strip,
  type Board,
  type BoardCard,
  type SideName,
} from './state'
import type { PokemonView } from './view'

/**
 * Reads what the text of an attack does to its own damage. As in effects.ts, the rules follow the
 * wording, and a sentence that no rule recognises completely is left over. What the board does not
 * hold, such as the number of heads, is asked.
 */

export interface Question {
  /** For the answer of the user. */
  key: string
  label: string
  /** "yes-no" is 1 or 0. */
  kind: 'number' | 'yes-no'
  min: number
  /** Null when there is no limit. */
  max: number | null
  /** The answer is a multiple of this. */
  step: number
}

/** One attack against one target, on a board. */
export interface AttackContext {
  /** Its card is that of the attacker. */
  place: Place
  attacker: PokemonView
  /** The attacker before the attack changed anything. */
  before: PokemonView
  /** The opposing Active Pokémon. */
  defending: PokemonView | undefined
  target: PokemonView | undefined
  onBench: boolean
  /** Whether the attack made the target the Active Pokémon. */
  switchedIn: boolean
  /** With what other cards change. */
  cost: readonly string[]
  /** How many Energy of the cost can be paid. */
  paid: number
  /** Of the target, with what the user entered. Null when it is not known. */
  remainingHp: number | null
  ask: (question: Question) => number
}

type Count = (context: AttackContext) => number
type Check = (context: AttackContext) => boolean
/** Which of the opposing Pokémon the attack can reach. */
type Reach = 'active' | 'bench' | 'any' | 'switched in'
interface Hit {
  to: Reach
  on: Test
}

type Part = (
  | { kind: 'more'; amount: number; count: Count | null }
  /** `also` when it comes with the printed damage, and does not replace it. */
  | { kind: 'does'; hit: Hit; amount: number; count: Count | null; also: boolean }
  | { kind: 'base'; amount: number }
  | { kind: 'nothing' }
  | { kind: 'ignores'; weakness: boolean; resistance: boolean; effects: boolean }
  | { kind: 'counters'; hit: Hit; count: Count }
  /** Damage counters until this HP is left. */
  | { kind: 'until'; hit: Hit; hp: number }
  | { kind: 'knocks out'; hit: Hit }
  /** What happens before the damage. */
  | { kind: 'before'; change: (board: Board, pokemon: BeforeDamage) => Board }
  | { kind: 'cost'; cost: string[] | null }
  | { kind: 'first turn' }
  /** Something that the user must know. */
  | { kind: 'note'; text: string }
  /** It does what an attack of one of these Pokémon does. */
  | { kind: 'copies'; from: (pokemon: PokemonView, place: Place) => boolean }
) & { when: Check[] }
type NewPart<T = Part> = T extends Part ? Omit<T, 'when'> : never

interface BeforeDamage {
  side: SideName
  attacker: number
  target: number
  /** Whether effects of the attack on the target are prevented. */
  prevented: boolean
}

export interface AttackText {
  parts: Part[]
  /** The sentences that no rule recognises. Null when there are none. */
  rest: string | null
}

const NO_TEXT: AttackText = { parts: [], rest: null }
const readCache = new Map<string, AttackText>()

/** The same text with the same printed damage always gives the same result. */
export function readAttack(attack: Attack): AttackText {
  if (!attack.effect && attack.damageSymbol === null) return NO_TEXT
  const key = `${formatDamage(attack)} ${attack.effect ?? ''}`
  const known = readCache.get(key)
  if (known) return known
  const read = readSentences(attack)
  readCache.set(key, read)
  return read
}

interface Coins {
  /** Null when they are flipped until tails. */
  count: Count | null
  single: boolean
}

/** What earlier sentences say, for "for each heads", "in this way" and "If you do". */
interface Earlier {
  coins: Coins | null
  /** How many things can be discarded, revealed or chosen. */
  found: { count: Count; exact: boolean } | null
  done: Check
  cannot: Check | null
}

function readSentences({ effect, damageSymbol }: Attack): AttackText {
  const parts: Part[] = []
  const rest: string[] = []
  const earlier: Earlier = { coins: null, found: null, done: () => true, cannot: null }
  for (const sentence of splitSentences(separate(tidy(effect ?? '')))) {
    const found = readSentence(sentence.replace(/\.$/, ''), earlier)
    if (found) parts.push(...found)
    else if (!isHarmlessForAttack(sentence)) rest.push(sentence)
  }
  // Something must work out damage such as "30+".
  const total = ({ kind }: Part) => kind === 'more' || kind === 'does' || kind === 'base'
  if (damageSymbol !== null && !rest.length && !parts.some(total)) rest.push(effect ?? '')
  return { parts, rest: rest.length ? rest.join(' ') : null }
}

/** Makes sentences of the parts that can stand alone, so that each needs one rule. */
const separate = (text: string) =>
  text
    .replace(/ \(Don't apply Weakness and Resistance for Benched Pokémon\.\)/g, '')
    .replace(
      /(?:, and| and(?= place \d)) (this attack|discard|heal|place|Knock Out)(?= )/g,
      (_match, start: string) => `. ${capital(start)}`,
    )

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// --- Questions ---

function ask(context: AttackContext, question: Omit<Question, 'step'> & { step?: number }): number {
  const { min, max } = question
  // There is nothing to choose.
  return max !== null && max <= min ? min : context.ask({ step: 1, ...question })
}
const askYesNo = (context: AttackContext, label: string, possible = true) =>
  ask(context, { key: label, label, kind: 'yes-no', min: 0, max: possible ? 1 : 0 }) === 1

/** Labels show no icons. */
const words = (text: string) =>
  text.replace(/\{\w\}/g, (code) => TYPES.get(code) ?? code).replace(/ in this way$/, '')

const askHeads = (context: AttackContext, { count, single }: Coins) => {
  const max = count ? count(context) : null
  return single
    ? Number(askYesNo(context, 'Is the coin heads?'))
    : ask(context, { key: 'heads', label: 'Number of heads', kind: 'number', min: 0, max })
}

// --- What is counted ---

const sum = <T>(items: readonly T[], amount: (item: T) => number) =>
  items.reduce((total, item) => total + amount(item), 0)

/** Which Pokémon, such as "this Pokémon" or "all of your Benched Pokémon". */
function readPlaces(text: string): ((context: AttackContext) => PokemonView[]) | null {
  const one = (pokemon: PokemonView | undefined) => (pokemon ? [pokemon] : [])
  switch (text) {
    case 'this Pokémon':
      return ({ attacker }) => [attacker]
    case "your opponent's Active Pokémon":
      return ({ defending }) => one(defending)
    case 'that Pokémon':
      return ({ target }) => one(target)
    case 'both Active Pokémon':
      return ({ attacker, defending }) => [attacker, ...one(defending)]
    case 'all Pokémon':
      return ({ place }) => place.view.pokemon
  }
  const scope = readScope(text)
  return scope && (({ place }) => place.view.pokemon.filter((pokemon) => scope(pokemon, place)))
}

interface EnergyCount {
  /** The Energy provided. */
  provided: (pokemon: PokemonView) => number
  cards: (pokemon: PokemonView) => number
}

/** Reads words such as "{W} Energy", "Basic Energy" or "Team Rocket's Energy". */
function readEnergy(text: string): EnergyCount | null {
  const kind = /^(Basic |Special )?(?:(\{\w\}) )?Energy(?: and each (\{\w\}) Energy)?$/.exec(text)
  const count = (
    isKind: (card: BoardCard) => boolean,
    types: readonly string[],
    asCards = false,
  ): EnergyCount => {
    const matching = (pokemon: PokemonView) =>
      pokemon.energyCards
        .filter(({ card }) => isKind(card))
        .map(({ provides }) =>
          provides.filter((can) => !types.length || types.some((type) => can.includes(type))),
        )
    const cards = (pokemon: PokemonView) =>
      types.length
        ? matching(pokemon).filter(({ length }) => length > 0).length
        : matching(pokemon).length
    return {
      cards,
      provided: asCards ? cards : (pokemon) => sum(matching(pokemon), ({ length }) => length),
    }
  }
  if (kind) {
    const [, group, ...codes] = kind
    const types = codes.flatMap((code) => (code ? [TYPES.get(code)!] : []))
    if (group === 'Basic ') return count(({ name }) => basicEnergyType(name) !== null, types)
    // "Special Energy" is the card, however much it provides.
    if (group) return count(({ name }) => basicEnergyType(name) === null, types, true)
    return count(() => true, types)
  }
  // One card, such as "Voltaic {L} Energy".
  const name = words(text)
  if (!/^[A-Z].* Energy$/.test(name) || name.includes(' and ')) return null
  return count((card) => plain(card.name) === name, [], true)
}

/** Reads what a card in the discard pile must be, such as "Basic {W} Energy". */
function readCardTest(
  text: string,
): ((card: BoardCard, stored: Card | undefined) => boolean) | null {
  const suffix =
    / that ha(?:s|ve) (?:"([^"]+)" in (?:its|their) names?|the ([^.]+?) (attack|Ability))$/.exec(
      text,
    )
  if (suffix) {
    const [, part, title, where] = suffix
    const test = readCardTest(text.slice(0, suffix.index))
    if (!test) return null
    if (part) return (card, stored) => test(card, stored) && plain(card.name).includes(part)
    return (card, stored) =>
      test(card, stored) &&
      !!stored?.[where === 'attack' ? 'attacks' : 'abilities'].some(
        ({ name }) => plain(name) === title,
      )
  }
  const kindOf = ({ name, kind }: BoardCard, stored: Card | undefined) => {
    if (basicEnergyType(name)) return 'Basic Energy'
    if (!stored) return kind
    if (stored.category === 'Energy') return `${stored.energyType} Energy`
    return stored.category === 'Pokemon' ? 'Pokemon' : (stored.trainerType ?? '')
  }
  const group = text.replace(/ cards?$/, '')
  const energy = /^(Basic )?(?:(\{\w\}) )?Energy$/.exec(group)
  if (energy) {
    const [, basic, code] = energy
    if (code && !basic) return null
    return (card, stored) => {
      if (code) return basicEnergyType(card.name) === TYPES.get(code)
      return basic ? kindOf(card, stored) === 'Basic Energy' : / Energy$/.test(kindOf(card, stored))
    }
  }
  const tagged = /^(Ancient|Future)(?: (Supporter))?$/.exec(group)
  if (tagged) {
    const [, tag, kind] = tagged
    return (card, stored) =>
      !!stored?.tags.includes(tag!) && (!kind || kindOf(card, stored) === kind)
  }
  if (group === 'Pokémon') return (card, stored) => kindOf(card, stored) === 'Pokemon'
  if (['Item', 'Supporter', 'Stadium'].includes(group)) {
    return (card, stored) => kindOf(card, stored) === group
  }
  return /^[A-Z][\wé'. -]*$/.test(group) && !/Pokémon|Energy|\b(?:Trainer|Tool)\b/.test(group)
    ? ({ name }) => plain(name) === group
    : null
}

const countDiscarded = (words: string, own: boolean): Count | null => {
  const test = readCardTest(words)
  return (
    test &&
    (({ place }) =>
      (own ? ownSide : otherPlayer)(place).discard.filter((card) =>
        test(card, place.view.cards.get(card.id)),
      ).length)
  )
}

/** The text of a card says nothing about damage when it changes this, so the reader does not know it. */
function changesRetreat({ place }: AttackContext, defending: PokemonView): boolean {
  return place.view.sources.some(({ text, offBy, holder, side }) => {
    if (!text || offBy !== null || !/\bRetreat Cost\b/.test(text)) return false
    if (
      /Retreat Cost of the Pokémon this card is attached to|(?:attached to|this Pokémon|, it) has no Retreat Cost/.test(
        text,
      )
    ) {
      return holder === defending
    }
    if (side === null || /\bboth\b/.test(text)) return true
    return /opponent's Active/.test(text) === (side !== defending.side)
  })
}

const retreatCost: Count = (context) => {
  const { defending } = context
  if (!defending) return 0
  const printed = defending.card?.retreat ?? 0
  if (!changesRetreat(context, defending)) return printed
  const label = `Retreat Cost of ${defending.name} now (${printed} on the card)`
  return ask(context, {
    key: 'retreat',
    label,
    kind: 'number',
    min: 0,
    max: Math.max(5, printed + 1),
  })
}

/** What comes after "for each". */
const COUNTS: [RegExp, (match: RegExpExecArray, earlier: Earlier) => Count | null][] = [
  [/^heads$/, (_match, { coins }) => coins && ((context) => askHeads(context, coins))],
  [
    /^tails$/,
    (_match, { coins }) =>
      coins?.count
        ? (context) =>
            ask(context, {
              key: 'tails',
              label: 'Number of tails',
              kind: 'number',
              min: 0,
              max: coins.count!(context),
            })
        : null,
  ],
  [
    /^(.*?)(?: that)?(?: you)? ?(?:discarded|revealed|placed|find there|chose a Pokémon)(?: in this way)?(?: that has the .+ attack)?$/,
    ([phrase], { found }) =>
      found &&
      ((context) => {
        const max = found.count(context)
        return found.exact
          ? max
          : ask(context, {
              key: 'found',
              label: phrase.startsWith('time ')
                ? 'How many times the target is chosen'
                : `How many: ${words(phrase)}`,
              kind: 'number',
              min: 0,
              max,
            })
      }),
  ],
  [
    /^damage counter on (?:all of )?(.+)$/,
    ([, where]) => {
      const places = readPlaces(where!)
      return places && ((context) => sum(places(context), ({ pokemon }) => pokemon.counters))
    },
  ],
  [
    /^type of Basic Energy attached to (?:all of )?(.+)$/,
    ([, where]) => {
      const places = readPlaces(where!)
      return (
        places &&
        ((context) =>
          new Set(
            places(context).flatMap(({ pokemon }) =>
              pokemon.energy.flatMap(({ name }) => basicEnergyType(name) ?? []),
            ),
          ).size)
      )
    },
  ],
  [
    /^(.*Energy)( card)? attached to (?:all of )?(.+)$/,
    ([, kind, card, where]) => {
      const energy = readEnergy(kind!)
      const places = readPlaces(where!)
      if (!energy || !places) return null
      return (context) => sum(places(context), card ? energy.cards : energy.provided)
    },
  ],
  [
    /^Pokémon Tool attached to (?:all of )?(.+)$/,
    ([, where]) => {
      const places = readPlaces(where!)
      return places && ((context) => sum(places(context), ({ pokemon }) => pokemon.tools.length))
    },
  ],
  [/^\{C\} in your opponent's Active Pokémon's Retreat Cost$/, () => retreatCost],
  [
    /^Special Condition affecting your opponent's Active Pokémon$/,
    () =>
      ({ defending }) =>
        defending?.pokemon.conditions.length ?? 0,
  ],
  [
    /^card in your (opponent's )?hand$/,
    ([, other]) =>
      ({ place }) =>
        (other ? otherPlayer : ownSide)(place).hand,
  ],
  [
    /^Prize card you have taken$/,
    () =>
      ({ place }) =>
        Math.max(0, 6 - ownSide(place).prizes),
  ],
  [
    /^Prize card your opponent took during their last turn$/,
    ([label]) =>
      (context) =>
        ask(context, {
          key: 'prizes',
          label: `How many: ${label}`,
          kind: 'number',
          min: 0,
          max: Math.max(0, 6 - otherPlayer(context.place).prizes),
        }),
  ],
  [
    /^(.+) in your (opponent's )?discard pile( that has the .+)?$/,
    ([, kind, other, suffix]) => countDiscarded(`${kind}${suffix ?? ''}`, !other),
  ],
  [/^(.+) on your Bench$/, ([, kind]) => countPlaces(`your Benched ${kind}`)],
  [/^(.+) you have in play$/, ([, kind]) => countPlaces(`your ${kind}`)],
  [/^of their (.+)$/, ([, kind]) => countPlaces(`your opponent's ${kind}`)],
  [/^of (your .+)$/, ([, places]) => countPlaces(places!)],
  [/^.+ \(both yours and your opponent's\)$/, ([places]) => countPlaces(places)],
]

function countPlaces(text: string): Count | null {
  const places = readPlaces(text)
  return places && ((context) => places(context).length)
}

function readAttackCount(text: string, earlier: Earlier): Count | null {
  for (const [pattern, read] of COUNTS) {
    const match = pattern.exec(text)
    const count = match && read(match, earlier)
    if (count) return count
  }
  const count = readCount(text)
  return count && (({ place }) => count(place))
}

// --- Conditions ---

const QUANTITY = 'no|any|at least \\d+|exactly \\d+(?: or \\d+)?|\\d+ or (?:more|fewer)'
const quantity = (pattern: string) => new RegExp(pattern.replace('QUANTITY', `(${QUANTITY})`))

/** Reads a number such as "3 or fewer". */
function readQuantity(text: string): (count: number) => boolean {
  const numbers = (text.match(/\d+/g) ?? []).map(Number)
  if (text === 'no') return (count) => count === 0
  if (text === 'any') return (count) => count > 0
  if (text.startsWith('exactly')) return (count) => numbers.includes(count)
  return text.endsWith('fewer') ? (count) => count <= numbers[0]! : (count) => count >= numbers[0]!
}
const compare = (text: string, count: Count | null): Check | null => {
  const fits = readQuantity(text)
  return count && ((context) => fits(count(context)))
}

const SUBJECT = "(this Pokémon|your opponent's Active Pokémon)"
const subjectOf = (text: string) => (context: AttackContext) =>
  text === 'this Pokémon' ? context.attacker : context.defending
const playerOf = (text: string) => (/^your opponent/.test(text) ? otherPlayer : ownSide)

const CONDITIONS: [RegExp, (match: RegExpExecArray, earlier: Earlier) => Check | null][] = [
  // The opposite of another one.
  [
    /^(you|your opponent) (?:don't|doesn't) have (.+)$/,
    ([, who, what], earlier) =>
      not(readAttackCondition(`${who} ${who === 'you' ? 'have' : 'has'} ${what}`, earlier)),
  ],
  [
    /^you didn't play (.+)$/,
    ([, what], earlier) => not(readAttackCondition(`you played ${what}`, earlier)),
  ],
  [
    /^(your opponent's Active Pokémon) isn't (.+)$/,
    ([, who, what], earlier) => not(readAttackCondition(`${who} is ${what}`, earlier)),
  ],

  // What an earlier sentence did.
  [/^(?:you do|you discarded any cards in this way)$/, (_match, { done }) => done],
  [/^you can't(?: discard .+)?$/, (_match, { cannot }) => cannot],
  [
    /^(heads|tails)$/,
    ([, side], { coins }) =>
      coins?.single ? (context) => askHeads(context, coins) === (side === 'heads' ? 1 : 0) : null,
  ],
  [
    /^(both|all|\d+) of them (?:is|are) heads$/,
    ([, amount], { coins }) =>
      coins?.count
        ? (context) =>
            askHeads(context, coins) ===
            (/\d/.test(amount!) ? Number(amount) : coins.count!(context))
        : null,
  ],

  [
    quantity('^(you have|your opponent has) QUANTITY Prize cards? remaining$'),
    ([, who, amount]) => compare(amount!, ({ place }) => playerOf(who!)(place).prizes),
  ],
  [
    quantity('^(you have|your opponent has) QUANTITY cards? in (?:your|their) hand$'),
    ([, who, amount]) => compare(amount!, ({ place }) => playerOf(who!)(place).hand),
  ],
  [
    quantity('^(you have|your opponent has) QUANTITY Benched Pokémon$'),
    ([, who, amount]) => compare(amount!, ({ place }) => playerOf(who!)(place).bench.length),
  ],
  [
    quantity('^you have QUANTITY ((?:\\{\\w\\} )?Energy) in play$'),
    ([, amount, kind]) => {
      const energy = readEnergy(kind!)
      return (
        energy &&
        compare(amount!, ({ place, attacker }) =>
          sum(
            place.view.pokemon.filter(({ side }) => side === attacker.side),
            energy.provided,
          ),
        )
      )
    },
  ],
  [
    quantity('^you have QUANTITY (.+) in your discard pile$'),
    ([, amount, kind]) => compare(amount!, countDiscarded(kind!, true)),
  ],
  [/^(.+) is in your discard pile$/, ([, kind]) => compare('any', countDiscarded(kind!, true))],
  [
    quantity(
      `^${SUBJECT} (?:already )?has QUANTITY damage counters? on it(?: before this attack does damage)?$`,
    ),
    ([, who, amount]) =>
      compare(amount!, (context) => subjectOf(who!)(context)?.pokemon.counters ?? 0),
  ],
  [
    /^(?:any of )?(your Benched .+) have any damage counters on them$/,
    ([, where]) => {
      const places = readPlaces(where!)
      return places && ((context) => places(context).some(({ pokemon }) => pokemon.counters > 0))
    },
  ],
  [
    /^all of your Benched Pokémon have at least 1 damage counter on them$/,
    () =>
      ({ place }) => {
        const { bench } = ownSide(place)
        return bench.length > 0 && bench.every(({ counters }) => counters > 0)
      },
  ],
  [
    /^this Pokémon has at least (\d+) extra Energy attached \(in addition to this attack's cost\)$/,
    ([, extra]) =>
      ({ attacker, cost, paid }) =>
        paid === cost.length && attacker.energy.length - cost.length >= Number(extra),
  ],
  [
    /^this Pokémon has more Energy attached than your opponent's Active Pokémon$/,
    () =>
      ({ attacker, defending }) =>
        attacker.energy.length > (defending?.energy.length ?? 0),
  ],
  [
    /^this Pokémon and your opponent's Active Pokémon have the same amount of Energy attached$/,
    () =>
      ({ attacker, defending }) =>
        attacker.energy.length === defending?.energy.length,
  ],
  [
    quantity(`^${SUBJECT} has QUANTITY (.*Energy) attached$`),
    ([, who, amount, kind]) => {
      const energy = readEnergy(kind!)
      return (
        energy &&
        compare(amount!, (context) => {
          const pokemon = subjectOf(who!)(context)
          return pokemon ? energy.provided(pokemon) : 0
        })
      )
    },
  ],
  [
    /^(your Benched Pokémon) have any (.*Energy) attached$/,
    ([, where, kind]) => {
      const energy = readEnergy(kind!)
      const places = readPlaces(where!)
      return energy && places && ((context) => places(context).some((one) => energy.cards(one) > 0))
    },
  ],
  [
    new RegExp(`^${SUBJECT} has a Pokémon Tool attached$`),
    ([, who]) =>
      (context) =>
        (subjectOf(who!)(context)?.pokemon.tools.length ?? 0) > 0,
  ],
  [
    /^this Pokémon's remaining HP is (\d+) or less$/,
    ([, most]) =>
      ({ attacker }) => {
        const left = hpLeft(attacker)
        return left !== null && left <= Number(most)
      },
  ],
  [
    /^your opponent's Active Pokémon has no Retreat Cost$/,
    () => (context) => !!context.defending && retreatCost(context) === 0,
  ],
  [
    /^the Retreat Cost of your opponent's Active Pokémon is ((?:\{C\})+) or more$/,
    ([, codes]) => {
      const least = readCost(codes!).length
      return (context) => retreatCost(context) >= least
    },
  ],
  [
    /^your opponent's Active Pokémon has (\{\w\}) (Weakness|Resistance)$/,
    ([, code, kind]) =>
      ({ defending }) =>
        !!defending?.card?.[kind === 'Weakness' ? 'weaknesses' : 'resistances'].some(
          ({ type }) => type === TYPES.get(code!),
        ),
  ],
  [
    new RegExp(`^${SUBJECT} is affected by a Special Condition$`),
    ([, who]) =>
      (context) =>
        (subjectOf(who!)(context)?.pokemon.conditions.length ?? 0) > 0,
  ],
  [
    new RegExp(`^${SUBJECT} is (?!affected)(.+)$`),
    ([, who, what]) => {
      const kinds = what!.split(' or ').map((kind) => {
        const words = kind.replace(/^an? /, '')
        return readPokemon(words.includes('Pokémon') ? words : `${words} Pokémon`)
      })
      if (!kinds.every((test) => test !== null)) return null
      return (context) => {
        const pokemon = subjectOf(who!)(context)
        return !!pokemon && kinds.some((test) => test(pokemon))
      }
    },
  ],
  [
    /^(?:you have )?(.+?)(?: is| are)? on your Bench$/,
    ([, words]) => {
      const kinds = words!.replace(/^(?:any|an?) /, '')
      const names = kinds.includes('Pokémon') ? [kinds] : kinds.split(' and ')
      const all = names.map((name) => readPlaces(`your Benched ${name}`))
      if (!all.every((places) => places !== null)) return null
      return (context) => all.every((places) => places(context).length > 0)
    },
  ],

  [
    /^a Stadium is in play$/,
    () =>
      ({ place }) =>
        place.view.board.stadium !== null,
  ],
  [
    /^there is no Stadium in play$/,
    () =>
      ({ place }) =>
        place.view.board.stadium === null,
  ],
  [
    /^a Stadium that has "(.+)" in its name is in play$/,
    ([, part]) =>
      ({ place }) =>
        !!place.view.board.stadium && plain(place.view.board.stadium.name).includes(part!),
  ],
  // The board does not know who played it.
  [
    /^you have a Stadium in play$/,
    () => (context) =>
      askYesNo(
        context,
        'Did the attacking player play the Stadium?',
        context.place.view.board.stadium !== null,
      ),
  ],
  [
    /^any of your Pokémon in play are the same type as any of your opponent's Pokémon in play$/,
    () =>
      ({ place, attacker }) => {
        const typesOf = (own: boolean) =>
          place.view.pokemon
            .filter(({ side }) => (side === attacker.side) === own)
            .flatMap(({ types }) => types)
        return typesOf(true).some((type) => typesOf(false).includes(type))
      },
  ],
  [
    /^you played (?:an? )?(.+?) from your hand during this turn$/,
    ([, kind]) => {
      // "a Supporter card that has …" has its "card" in the middle.
      const test = readCardTest(kind!.replace(/ card(?= that )/, ''))
      return (
        test &&
        (({ place }) =>
          ownSide(place).played.some((card) => test(card, place.view.cards.get(card.id))))
      )
    },
  ],
]

/** What happened before, and the deck: the board does not hold it. */
const NOT_ON_BOARD = /\b(?:this|last) turn$|^there are \d+ or fewer cards in your deck$/

const not = (condition: Check | null): Check | null =>
  condition && ((context) => !condition(context))

function readAttackCondition(text: string, earlier: Earlier): Check | null {
  for (const [pattern, read] of CONDITIONS) {
    const match = pattern.exec(text)
    const condition = match && read(match, earlier)
    if (condition) return condition
  }
  const condition = readCondition(text)
  if (condition) return ({ place }) => condition(place)
  return NOT_ON_BOARD.test(text) ? (context) => askYesNo(context, words(capital(text))) : null
}

// --- What an attack does ---

const anyPokemon: Test = () => true

/** Reads which Pokémon get damage. "own" when they are never the target. */
function readHit(text: string): Hit | 'own' | null {
  if (text === 'the new Active Pokémon') return { to: 'switched in', on: anyPokemon }
  if (/^(?:that Pokémon|the chosen Pokémon|it)$/.test(text)) return { to: 'any', on: anyPokemon }
  const places = text
    .replace(/^(?:each of \d of|each of|\d of|each) /, '')
    .replace(/, except for this Pokémon$/, '')
  if (/^your (?!opponent's )/.test(places)) return 'own'
  const both = places.endsWith(" (both yours and your opponent's)")
  const match = /^(your opponent's )?(Active |Benched )?(.+)$/.exec(
    places.replace(" (both yours and your opponent's)", ''),
  )!
  const [, owner, spot, kind] = match
  if (both === (owner !== undefined)) return null
  // "Benched Pokémon ex or Benched Pokémon V".
  const on = readPokemon(kind!.replace(/ or Benched /, ' and '))
  return on && { to: spot === 'Active ' ? 'active' : spot ? 'bench' : 'any', on }
}

const ACTIVE: Hit = { to: 'active', on: anyPokemon }

/** For damage or counters to `where`. Damage to the own Pokémon changes nothing here. */
function hitParts(where: string, make: (hit: Hit) => NewPart): NewPart[] | null {
  const hit = readHit(where)
  if (!hit) return null
  if (hit === 'own') return []
  if (hit.to !== 'switched in') return [make(hit)]
  return [{ kind: 'before', change: (board, { target }) => moveToActive(board, target) }, make(hit)]
}

/** The amount for each thing counted. Undefined when it cannot be read. */
const readEach = (each: string | undefined, earlier: Earlier): Count | null | undefined =>
  each === undefined ? null : (readAttackCount(each, earlier) ?? undefined)

/** Each rule covers the whole text it gets, or gives null. */
const RULES: [RegExp, (match: RegExpExecArray, earlier: Earlier) => NewPart[] | null][] = [
  [
    /^this attack does (\d+) (more|less) damage(?: for each (.+))?$/i,
    ([, number, more, each], earlier) => {
      const count = readEach(each, earlier)
      if (count === undefined) return null
      return [{ kind: 'more', amount: Number(number) * (more === 'more' ? 1 : -1), count }]
    },
  ],
  [
    /^this attack does (\d+) damage for each (.+)$/i,
    ([, amount, each], earlier) => {
      const count = readAttackCount(each!, earlier)
      return count && [{ kind: 'does', hit: ACTIVE, amount: Number(amount), count, also: false }]
    },
  ],
  [
    /^this attack (also )?does (\d+) damage to (.+?)(?: for each (.+))?$/i,
    ([, also, amount, where, each], earlier) => {
      const count = readEach(each, earlier)
      if (count === undefined) return null
      return hitParts(where!, (hit) => ({
        kind: 'does',
        hit,
        amount: Number(amount),
        count,
        also: !!also,
      }))
    },
  ],
  [
    /^For (each time you chose a Pokémon), do (\d+) damage to it$/,
    ([, each, amount], earlier) => {
      const count = readAttackCount(each!.slice('each '.length), earlier)
      const hit: Hit = { to: 'any', on: anyPokemon }
      return count && [{ kind: 'does', hit, amount: Number(amount), count, also: false }]
    },
  ],
  [/^this attack does nothing$/i, () => [{ kind: 'nothing' }]],
  [
    /^this attack's base damage is (\d+)$/i,
    ([, amount]) => [{ kind: 'base', amount: Number(amount) }],
  ],
  [
    /^this (?:attack's )?damage isn't affected by (Weakness or Resistance|Weakness|Resistance)?(?:, or by )?(any effects on (?:your opponent's Active|those) Pokémon)?$/i,
    ([, types, effects]) => [
      {
        kind: 'ignores',
        weakness: !!types?.includes('Weakness'),
        resistance: !!types?.includes('Resistance'),
        effects: !!effects,
      },
    ],
  ],
  [
    /^You may do (\d+) more damage$/,
    ([, amount], { done }) => [{ kind: 'more', amount: Number(amount), count: ifTrue(done) }],
  ],
  [
    /^You may (.+?) (?:and|to) have this attack do (\d+) more damage$/,
    ([, action, amount]) => {
      const label = `Do you ${words(action!)}?`
      const count = ifTrue((context) => askYesNo(context, label))
      return [{ kind: 'more', amount: Number(amount), count }]
    },
  ],

  [
    /^(?:put|place) (\d+) damage counters? on (.+?)(?: for each (.+))?$/i,
    ([, number, where, each], earlier) => {
      const amount = Number(number)
      if (where!.endsWith(' in any way you like')) {
        const places = where!.slice(0, -' in any way you like'.length)
        return hitParts(places, (hit) => ({ kind: 'counters', hit, count: askCounters(amount) }))
      }
      const count = readEach(each, earlier)
      if (count === undefined) return null
      return hitParts(where!, (hit) => ({
        kind: 'counters',
        hit,
        count: (context) => amount * (count ? count(context) : 1),
      }))
    },
  ],
  [
    /^Choose (\d of your opponent's Pokémon) and put (\d+) damage counters on each of them$/,
    ([, where, amount]) =>
      hitParts(where!, (hit) => ({ kind: 'counters', hit, count: () => Number(amount) })),
  ],
  [
    /^(?:put|place) damage counters on (.+) until its remaining HP is (\d+)$/i,
    ([, where, hp]) => hitParts(where!, (hit) => ({ kind: 'until', hit, hp: Number(hp) })),
  ],
  [
    /^Move all damage counters from 1 of (your Benched .+?) to (.+)$/,
    ([, from, to]) => {
      const places = readPlaces(from!)
      if (!places) return null
      const count: Count = (context) => {
        const all = places(context).map(({ pokemon }) => pokemon.counters)
        return all.length ? askMoved(context, Math.min(...all), Math.max(...all)) : 0
      }
      return hitParts(to!, (hit) => ({ kind: 'counters', hit, count }))
    },
  ],
  [
    /^You may move any number of damage counters from (your opponent's Benched Pokémon) to their Active Pokémon$/,
    ([, from]) => {
      const places = readPlaces(from!)!
      const count: Count = (context) =>
        askMoved(
          context,
          0,
          sum(places(context), ({ pokemon }) => pokemon.counters),
        )
      return [{ kind: 'counters', hit: ACTIVE, count }]
    },
  ],
  [
    /^You may move any number of damage counters from your opponent's Pokémon to their other Pokémon in any way you like$/,
    () => {
      const count: Count = (context) =>
        askMoved(
          context,
          0,
          sum(context.place.view.pokemon, ({ side, pokemon }) =>
            side !== context.attacker.side && pokemon !== context.target?.pokemon
              ? pokemon.counters
              : 0,
          ),
        )
      return [{ kind: 'counters', hit: { to: 'any', on: anyPokemon }, count }]
    },
  ],
  [
    /^Double the number of damage counters on (each of your opponent's Pokémon)$/,
    ([, where]) => hitParts(where!, (hit) => ({ kind: 'counters', hit, count: countersOn })),
  ],
  [
    /^choose (\d of your opponent's Pokémon) and quadruple the number of damage counters on each of them$/,
    ([, where]) =>
      hitParts(where!, (hit) => ({
        kind: 'counters',
        hit,
        count: (context) => 3 * countersOn(context),
      })),
  ],

  [
    /^(?:it|that Pokémon|your opponent's Active Pokémon|Both Active Pokémon) (?:is|are) Knocked Out$/,
    () => [{ kind: 'knocks out', hit: ACTIVE }],
  ],
  [/^Knock Out (.+)$/, ([, where]) => hitParts(where!, (hit) => ({ kind: 'knocks out', hit }))],

  [
    /^this attack can be used for ((?:\{\w\})+)$/,
    ([, codes]) => [{ kind: 'cost', cost: readCost(codes!) }],
  ],
  [/^ignore all Energy in this attack's cost$/, () => [{ kind: 'cost', cost: null }]],
]

const ifTrue =
  (check: Check): Count =>
  (context) =>
    Number(check(context))
const countersOn: Count = ({ target }) => target?.pokemon.counters ?? 0
const askCounters =
  (max: number): Count =>
  (context) =>
    ask(context, {
      key: 'counters',
      label: 'How many of the damage counters go on the target',
      kind: 'number',
      min: 0,
      max,
    })
const askMoved = (context: AttackContext, min: number, max: number) =>
  ask(context, {
    key: 'moved',
    label: 'How many damage counters are moved to the target',
    kind: 'number',
    min,
    max,
  })

function readRule(text: string, earlier: Earlier): Part[] | null {
  for (const [pattern, read] of RULES) {
    const match = pattern.exec(text)
    const parts = match && read(match, earlier)
    if (parts) return parts.map((part) => ({ ...part, when: [] }))
  }
  return null
}

function readConditional(text: string, earlier: Earlier): Part[] | null {
  if (!text.startsWith('If ')) return null
  const body = text.slice('If '.length)
  // As much as the damage done to it, which the board does not know.
  const damaged =
    /^(this Pokémon was damaged by an attack during your opponent's last turn), this attack does that much more damage$/
  if (damaged.test(body)) {
    const count: Count = (context) =>
      ask(context, {
        key: 'taken',
        label: 'Damage done to this Pokémon by an attack during the last turn',
        kind: 'number',
        min: 0,
        max: null,
        step: DAMAGE_PER_COUNTER,
      })
    return [{ kind: 'more', amount: 1, count, when: [] }]
  }
  // The condition can have commas too.
  for (let comma = body.indexOf(', '); comma >= 0; comma = body.indexOf(', ', comma + 1)) {
    const parts = readRule(body.slice(comma + 2), earlier)
    if (!parts) continue
    const when = readAttackCondition(body.slice(0, comma), earlier)
    if (when) return parts.map((part) => ({ ...part, when: [when] }))
  }
  return null
}

/** Something that an attack counts later, or that decides whether it does anything. */
const STEPS: [RegExp, (match: RegExpExecArray, earlier: Earlier) => Part[] | null][] = [
  [
    /^(?:Flip|Your opponent flips|Choose 1 of your opponent's Pokémon and flip|For each of your opponent's Pokémon, flip) (a coin|\d+ coins)(?:( until you get tails)| for each (.+))?$/,
    ([, coins, until, each], earlier) => {
      const number = coins === 'a coin' ? 1 : parseInt(coins!)
      const count = each === undefined ? () => number : readAttackCount(each, earlier)
      earlier.coins = null
      if (!count) return null
      earlier.coins = {
        count: until ? null : count,
        single: number === 1 && !until && each === undefined,
      }
      return []
    },
  ],
  [
    /^(?:You may d|D)iscard (all|any amount of|any number of|up to \d+|\d+|an?) (.+?) from (?:among )?(this Pokémon|your Benched Pokémon|your Pokémon)$/,
    ([, amount, kind, where], earlier) => {
      const energy = readEnergy(kind!.replace(/ cards?$/, ''))
      const places = readPlaces(where!)
      if (!energy || !places) return null
      const most = /\d+/.exec(amount!)
      earlier.found = {
        count: (context) =>
          Math.min(most ? Number(most[0]) : Infinity, sum(places(context), energy.cards)),
        exact: amount === 'all',
      }
      return []
    },
  ],
  [
    /^(?:You may d|D)iscard (?:any number of|up to (\d+)) .+ from your hand$/,
    ([, most], earlier) => {
      const limit = most ? Number(most) : Infinity
      earlier.found = {
        count: ({ place }) => Math.min(limit, ownSide(place).hand),
        exact: false,
      }
      return []
    },
  ],
  [
    /^(?:Discard|Reveal) the (?:top|bottom) (?:(\d+) cards|card) of (?:your|(each player's)) deck$/,
    ([, cards, both], earlier) => {
      const most = Number(cards ?? 1) * (both ? 2 : 1)
      earlier.found = { count: () => most, exact: false }
      return []
    },
  ],
  [
    /^Reveal any number of .+ from your hand$/,
    (_match, earlier) => {
      earlier.found = { count: ({ place }) => ownSide(place).hand, exact: false }
      return []
    },
  ],
  [
    /^Your opponent reveals their hand$/,
    (_match, earlier) => {
      earlier.found = { count: ({ place }) => otherPlayer(place).hand, exact: false }
      return []
    },
  ],
  [
    /^(?:Put up to (\d+) damage counters on this Pokémon|Choose 1 of your opponent's Pokémon (\d+) times)$/,
    ([, counters, times], earlier) => {
      const most = Number(counters ?? times)
      earlier.found = { count: () => most, exact: false }
      return []
    },
  ],

  [
    /^Discard a Stadium in play$/,
    (_match, earlier) => {
      earlier.cannot = ({ place }) => place.view.board.stadium === null
      return []
    },
  ],
  [
    /^Discard (an?|\d+) (.+) cards? from your hand$/,
    ([, amount, kind], earlier) => {
      const least = Number(amount) || 1
      const label = `Can you discard ${amount} ${words(kind!)} from your hand?`
      earlier.cannot = (context) => !askYesNo(context, label, ownSide(context.place).hand >= least)
      return []
    },
  ],
  [
    /^Before doing damage, discard all Pokémon Tools( and Special Energy)? from (this|your opponent's Active) Pokémon$/,
    ([, energy, whose], earlier) => {
      const own = whose === 'this'
      if (own) earlier.cannot = ({ before }) => before.pokemon.tools.length === 0
      return [
        {
          kind: 'before',
          change: (board, { side, attacker, prevented }) => {
            if (own) return strip(board, attacker, !!energy)
            const active = board.sides[otherSide(side)].active
            return active && !prevented ? strip(board, active.key, !!energy) : board
          },
          when: [],
        },
      ]
    },
  ],
  [
    /^Choose 1 of (your (?:Benched|opponent's Active) .*Pokémon)'s attacks and use it as this attack$/,
    ([, where]) => {
      const from = readScope(where!)
      return from && [{ kind: 'copies', from, when: [] }]
    },
  ],
  [
    /^If you go first, you can use this attack during your first turn$/,
    () => [{ kind: 'first turn', when: [] }],
  ],
  [
    /^You can use this attack only if .+$|^If .+, (?:this attack can't be used|you can't use this attack during your first turn)$/,
    ([text]) => [{ kind: 'note', text: `${text}.`, when: [] }],
  ],
  [
    /^Before doing damage, you may attach any number of .+ from your hand to this Pokémon$/,
    ([text]) => [{ kind: 'note', text: `${text}. Attach them on the board first.`, when: [] }],
  ],
]

/** Null when no rule recognises it. */
function readSentence(text: string, earlier: Earlier): Part[] | null {
  // "If you do" is about the sentence before it.
  if (!text.startsWith('If ')) {
    const option = /^You may (.+)$/.exec(text)?.[1]
    const label = option && `Do you ${words(option)}?`
    earlier.done = !label
      ? () => true
      : (context) => {
          const { place } = context
          const possible =
            (!/^discard a Stadium in play$/.test(option) || place.view.board.stadium !== null) &&
            (!/^discard your hand$/.test(option) || ownSide(place).hand > 0)
          return askYesNo(context, label, possible)
        }
  }
  for (const [pattern, read] of STEPS) {
    const match = pattern.exec(text)
    const parts = match && read(match, earlier)
    if (parts) return parts
  }
  return readRule(text, earlier) ?? readConditional(text, earlier)
}

// --- Sentences that change nothing for this attack ---

/** What an attack leaves for a later turn. See `findLasting`. */
const LATER =
  /^(?:During|At the end of|Until the end of) your (?:opponent's )?next turn\b|\buntil the end of your next turn\b/

const HARMLESS: readonly RegExp[] = [
  LATER,
  /^(?:You may have this|This) Pokémon (?:also )?(?:does|do) \d+ damage to itself\b/,
  /^Heal [^.]+\.$/,
  /^If your opponent's Pokémon is Knocked Out by damage from this attack, [^.]+\.$/,
  /^If the Defending Pokémon is an? [^,]+, it can't attack during your opponent's next turn\.$/,
  /^Choose 1 of your opponent's Active Pokémon's attacks\.$/,
  /^Put \d+ damage counters instead of \d+ on that Pokémon for this Special Condition\.$/,
  /^During Pokémon Checkup, (?:put|place) \d+ damage counters on that Pokémon instead of 1\.$/,
  /^Any attached cards, damage counters, [^.]+ remain on the new Pokémon\.$/,
  /^Search your deck\b/,
  /^(?:Your opponent's Active Pokémon|It) is now [A-Z][A-Za-z, ]+\.$/,
  // About what `LATER` says.
  /^If (?:tails|either of them is tails), that attack doesn't happen\.$/,
  /^If this Pokémon is no longer your Active Pokémon, this effect ends\.$/,
  /^Your opponent does this first\.$/,
  /^You may turn 1 of your face-down Prize cards face up\.$/,
  /^If you use this attack when you have exactly 1 Prize card remaining, you win this game\.$/,
]
/** Whatever else such a sentence says, somebody must read it. */
const NEVER_HARMLESS = /\bKnock|damage counter|this attack|\bBefore doing damage\b/

function isHarmlessForAttack(sentence: string): boolean {
  if (HARMLESS.some((pattern) => pattern.test(sentence))) return true
  if (sentence.startsWith('If ')) {
    for (
      let comma = sentence.indexOf(', ');
      comma >= 0;
      comma = sentence.indexOf(', ', comma + 1)
    ) {
      const body = capital(sentence.slice(comma + 2))
      if (HARMLESS.some((pattern) => pattern.test(body))) return true
    }
  }
  return !NEVER_HARMLESS.test(sentence) && isHarmless(sentence)
}

/**
 * The sentences that can change damage in a later turn: in the next turn of the same player when `own`
 * is true, and otherwise in the turn of the opponent.
 */
export function findLasting({ effect }: Attack, own: boolean): string[] {
  if (!effect) return []
  const when = own ? /\byour next turn\b/ : /\byour opponent's next turn\b/
  const matters =
    /\d+ (?:more|less) damage|[Pp]revent all damage|base damage|no Weakness|Weakness is now/
  return splitSentences(tidy(effect)).filter(
    (sentence) => when.test(sentence) && matters.test(sentence),
  )
}

// --- The result for one target ---

export interface AttackEffects {
  /** Null when the text that works it out is not recognised. */
  base: number | null
  baseText: string
  counters: number
  /** Whether its text Knocks Out the target, whatever the damage. */
  knocksOut: boolean
  /** Whether it always leaves the target some HP. */
  leavesHp: boolean
  /** Whether the text can do something to a target in this place. */
  reaches: boolean
  ignores: { weakness: boolean; resistance: boolean; effects: boolean }
}

export function applyAttackText(
  attack: Attack,
  { parts: all, rest }: AttackText,
  context: AttackContext,
  /** What the user entered instead of the base damage. */
  entered: number | null,
): AttackEffects {
  const { onBench, switchedIn, target, remainingHp } = context
  const inReach = ({ to }: Hit) =>
    to === 'switched in' ? switchedIn : to === 'any' || (to === 'bench') === onBench
  const reaches =
    (!onBench && !all.some((part) => 'hit' in part && part.hit.to === 'switched in')) ||
    all.some((part) => 'hit' in part && inReach(part.hit))
  const hits = ({ hit }: { hit: Hit }) => !!target && inReach(hit) && hit.on(target)
  const applies = ({ when }: Part) => when.every((check) => check(context))
  const ignores = { weakness: false, resistance: false, effects: false }
  const none: AttackEffects = {
    base: 0,
    baseText: 'The attack does nothing',
    counters: 0,
    knocksOut: false,
    leavesHp: false,
    reaches,
    ignores,
  }
  if (all.some((part) => part.kind === 'nothing' && applies(part))) return none

  let counters = 0
  let knocksOut = false
  let leavesHp = false
  for (const part of all) {
    if (part.kind === 'ignores' && applies(part)) {
      ignores.weakness ||= part.weakness
      ignores.resistance ||= part.resistance
      ignores.effects ||= part.effects
    } else if (part.kind === 'counters' && hits(part) && applies(part)) {
      counters += part.count(context)
    } else if (part.kind === 'until' && hits(part) && applies(part)) {
      if (remainingHp !== null) {
        counters += Math.max(0, Math.ceil((remainingHp - part.hp) / DAMAGE_PER_COUNTER))
      }
      leavesHp = true
    } else if (part.kind === 'knocks out' && hits(part) && applies(part)) {
      knocksOut = true
    }
  }
  const others = { counters, knocksOut, leavesHp, reaches, ignores }
  if (entered !== null) return { ...others, base: entered, baseText: String(entered) }

  /** What is added up, such as "30 × 6". */
  const terms: { amount: number; text: string }[] = []
  const add = (amount: number, count: Count | null) => {
    if (count === null) return void terms.push({ amount, text: String(Math.abs(amount)) })
    const times = count(context)
    terms.push({ amount: amount * times, text: `${Math.abs(amount)} × ${times}` })
  }
  const replaced = all.some((part) => part.kind === 'does' && !part.also)
  const lacksPart =
    attack.damageSymbol !== null &&
    !all.some(({ kind }) => kind === 'more' || kind === 'does' || kind === 'base')
  if (!replaced && (!onBench || (rest !== null && !reaches))) {
    if (lacksPart || (attack.damageSymbol !== null && !/^[+-]$/.test(attack.damageSymbol))) {
      return { ...others, base: null, baseText: '' }
    }
    const changed = all.find((part) => part.kind === 'base' && applies(part))
    add(changed?.kind === 'base' ? changed.amount : (attack.damage ?? 0), null)
  }
  for (const part of all) {
    if (part.kind === 'does' && hits(part) && applies(part)) add(part.amount, part.count)
    if (part.kind === 'more' && !onBench && applies(part)) add(part.amount, part.count)
  }
  const base = Math.max(
    0,
    sum(terms, ({ amount }) => amount),
  )
  const baseText = terms
    .map(({ amount, text }, index) =>
      index ? `${amount < 0 ? '−' : '+'} ${text}` : amount < 0 ? `−${text}` : text,
    )
    .join(' ')
  return { ...others, base, baseText: baseText || '0' }
}

/** The board on which the damage is done, or the same one when nothing happens before it. */
export const changeBefore = (board: Board, { parts }: AttackText, pokemon: BeforeDamage): Board =>
  parts.reduce(
    (last, part) =>
      part.kind === 'before' && findPokemon(last, pokemon.target)
        ? part.change(last, pokemon)
        : last,
    board,
  )

/** The cost that its text gives it now, or null when that is the printed one. */
export function ownCost({ parts }: AttackText, context: AttackContext): string[] | null {
  const part = parts.find(
    (part) => part.kind === 'cost' && part.when.every((check) => check(context)),
  )
  return part?.kind === 'cost' ? (part.cost ?? []) : null
}

export const notesOf = ({ parts }: AttackText): string[] =>
  parts.flatMap((part) => (part.kind === 'note' ? [part.text] : []))
export const worksFirstTurn = ({ parts }: AttackText): boolean =>
  parts.some(({ kind }) => kind === 'first turn')
/** The Pokémon whose attacks it can use, or null when it does something itself. */
export function copiesFrom({ parts }: AttackText, place: Place): PokemonView[] | null {
  const part = parts.find(({ kind }) => kind === 'copies')
  if (part?.kind !== 'copies') return null
  return place.view.pokemon.filter((pokemon) => part.from(pokemon, place))
}
