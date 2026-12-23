import { earlierStages, evolutionLine, type EvolutionLink } from '../../core/cards/evolution'
import { deckNameKey } from '../../core/cards/normalize'
import { createPokemonFinder } from '../../core/cards/pokemon'
import { rarityRank } from '../../core/cards/rarity'
import {
  createLegalityChecker,
  findRefused,
  sameCardKey,
  type LegalityCard,
} from '../../core/legality'
import type { CardGroups } from '../../core/collection'
import type { Printing } from '../../core/deckText'
import type { CardCheck } from '../../core/rotation'
import {
  EMPTY_QUERY,
  type CardDetails,
  type CardListItem,
  type CardQuery,
  type Catalog,
  type GroupedResults,
} from '../../shared/browse'
import type { DeckCardInfo } from '../../shared/decks'
import type { Format, Legality } from '../../shared/legality'
import {
  getDeckFacts,
  getEvolutionLinks,
  getSetSummaries,
  listCardsById,
  listExamples,
  queryCards,
  type StoredListItem,
} from '../db/browseQueries'
import { getCard, getDataVersion, getLegalityData } from '../db/cardQueries'
import type { Databases } from '../db/databases'

interface Prepared {
  key: string
  data: ReturnType<typeof getLegalityData>
  legality: Map<string, Legality>
  /** The Pokémon on each Pokémon card. */
  pokemon: Map<string, string[]>
  /** Every printing, by deckNameKey. */
  byName: Map<string, LegalityCard[]>
  /** Every card that evolves. */
  links: EvolutionLink[]
  /** Equal for printings of the same card, by card id. */
  sameCard: Map<string, string>
  /** The ids of every printing, by the values of `sameCard`. */
  printings: Map<string, string[]>
  /** The ids of banned printings, and of those from sets that are not legal. */
  refused: Set<string>
  /** Made when they are first needed. */
  coming?: { from: string; check: CardCheck }[]
}

/** Finds stored cards and adds the legality of each one on the current date. */
export function createCardBrowser(
  db: Databases['cards'],
  getFormat: () => Format,
  today: () => string,
  /** The printings the user has a copy of. */
  getOwnedIds: () => ReadonlySet<string> = () => new Set(),
) {
  let cached: Prepared | undefined

  /** Looking at every card is too slow to repeat for each search. */
  function prepare(): Prepared {
    const date = today()
    const format = getFormat()
    const key = `${date} ${getDataVersion(db)} ${JSON.stringify(format.periods)}`
    if (cached?.key === key) return cached

    const data = getLegalityData(db)
    const { cards, sets } = data
    const check = createLegalityChecker(format, date, cards, sets)
    // Equal results share one object, which makes sending thousands of cards much faster.
    const shared = new Map<string, Legality>()
    const share = (result: Legality) => {
      const text = `${result.status} ${result.reason}`
      if (!shared.has(text)) shared.set(text, result)
      return shared.get(text)!
    }
    const pokemonCards = cards.filter((card) => card.category === 'Pokemon')
    const findPokemon = createPokemonFinder(pokemonCards.map((card) => card.name))
    const byName = new Map<string, LegalityCard[]>()
    for (const card of cards) {
      const name = deckNameKey(card.name)
      const group = byName.get(name)
      if (group) group.push(card)
      else byName.set(name, [card])
    }
    const sameCard = new Map(cards.map((card) => [card.id, sameCardKey(card)]))
    const printings = new Map<string, string[]>()
    for (const [id, card] of sameCard) {
      const group = printings.get(card)
      if (group) group.push(id)
      else printings.set(card, [id])
    }
    cached = {
      key,
      data,
      legality: new Map(cards.map((card) => [card.id, share(check(card))])),
      pokemon: new Map(pokemonCards.map((card) => [card.id, findPokemon(card.name)])),
      byName,
      links: getEvolutionLinks(db),
      sameCard,
      printings,
      refused: findRefused(format, date, cards),
    }
    return cached
  }

  /** The legality of the stored cards under other rules, or on another date. */
  function checkWith(format: Format, date: string): CardCheck {
    const { cards, sets } = prepare().data
    const check = createLegalityChecker(format, date, cards, sets)
    const byId = new Map(cards.map((card) => [card.id, card]))
    return (id) => {
      const card = byId.get(id)
      return card && check(card)
    }
  }

  /** The rule changes after today, first one first. */
  function getComingRules(): { from: string; check: CardCheck }[] {
    const prepared = prepare()
    const format = getFormat()
    prepared.coming ??= format.periods
      .filter(({ from }) => from > today())
      .sort((a, b) => a.from.localeCompare(b.from))
      .map(({ from }) => ({ from, check: checkWith(format, from) }))
    return prepared.coming
  }

  const addLegality = (cards: StoredListItem[]): CardListItem[] => {
    const { legality } = prepare()
    return cards.map((card) => ({ ...card, legality: legality.get(card.id)! }))
  }

  /** Every matching printing. */
  const search = (query: CardQuery) => find(query, getOwnedIds)

  function find(
    { legality: wanted, owned, pokemon, ...query }: CardQuery,
    /** The printings that count as owned. */
    getOwned: () => ReadonlySet<string>,
  ): CardListItem[] {
    let found = addLegality(queryCards(db, query))
    if (wanted.length) found = found.filter((card) => wanted.includes(card.legality.status))
    if (owned.length) {
      const ids = getOwned()
      found = found.filter((card) => owned.includes(ids.has(card.id) ? 'owned' : 'not-owned'))
    }
    if (pokemon !== null) {
      const shown = prepare().pokemon
      found = found.filter((card) => shown.get(card.id)?.includes(pokemon))
    }
    return found
  }

  /**
   * The matching printings with each card once, in the place of its first legal printing, or of its
   * first one when none is legal. It is shown as the most ordinary of those printings, because a new
   * set can have only a rare version of an old card.
   */
  function searchGroups(query: CardQuery): GroupedResults {
    const { sameCard, printings } = prepare()
    const found = find(query, getOwnedCards)
    const isLegal = (card: CardListItem) => card.legality.status === 'legal'
    const groups = new Map<string, { place: CardListItem; shown: CardListItem }>()
    for (const card of found) {
      const key = sameCard.get(card.id)!
      const group = groups.get(key)
      if (!group || (isLegal(card) && !isLegal(group.shown))) {
        groups.set(key, { place: card, shown: card })
      } else if (
        isLegal(card) === isLegal(group.shown) &&
        rarityRank(card.rarity) < rarityRank(group.shown.rarity)
      ) {
        group.shown = card
      }
    }
    const cards = found.flatMap((card) => {
      const key = sameCard.get(card.id)!
      const { place, shown } = groups.get(key)!
      return place === card ? [{ ...shown, printings: printings.get(key)! }] : []
    })
    return { cards, matching: found.length }
  }

  /**
   * Every printing of the cards the user has a copy of. A printing that the format refuses counts
   * only for itself, as for missing cards.
   */
  function getOwnedCards(): Set<string> {
    const { sameCard, printings, refused } = prepare()
    const owned = new Set<string>()
    for (const id of getOwnedIds()) {
      owned.add(id)
      if (refused.has(id)) continue
      // None for a card that left the card data.
      for (const other of printings.get(sameCard.get(id) ?? '') ?? []) {
        if (!refused.has(other)) owned.add(other)
      }
    }
    return owned
  }

  /** Newest first. Ids that are not stored are left out. */
  const list = (ids: string[]) => addLegality(listCardsById(db, ids))

  /** The stored cards with the same name, and the ids of those that are the same card. */
  function getNamesakes(
    { id, name }: Pick<CardListItem, 'id' | 'name'>,
    { byName }: Pick<Prepared, 'byName'>,
  ) {
    const sameName = byName.get(deckNameKey(name)) ?? []
    const key = sameCardKey(sameName.find((other) => other.id === id)!)
    const printings = sameName.filter((other) => sameCardKey(other) === key)
    return { sameName, printings: new Set(printings.map((other) => other.id)) }
  }

  /** Like `list`, with what a deck needs to know. */
  function listForDeck(ids: string[]): DeckCardInfo[] {
    const facts = getDeckFacts(db, ids)
    // Once for all cards, because it reads the rules and the data version each time.
    const prepared = prepare()
    return list(ids).map((card) => {
      const { evolvesFrom, ...others } = facts.get(card.id)!
      return {
        ...card,
        ...others,
        evolvesFrom: earlierStages({ name: card.name, evolvesFrom }, prepared.links),
        hasOtherPrintings: getNamesakes(card, prepared).printings.size > 1,
      }
    })
  }

  /** What the collection needs to know about every stored card. */
  function getCardGroups(): CardGroups {
    const { sameCard, refused } = prepare()
    return { sameCard, refused }
  }

  /** Every stored card, newest first. */
  function listPrintings(): Printing[] {
    const keys = prepare().sameCard
    return search(EMPTY_QUERY).map((card) => ({ ...card, sameCard: keys.get(card.id)! }))
  }

  /** Null when the card is not stored, for example after an update removed it. */
  function getDetails(id: string): CardDetails | null {
    const stored = getCard(db, id)
    if (!stored) return null
    const { card, set } = stored
    const { sameName, printings } = getNamesakes(card, prepare())
    const named = list(sameName.map((other) => other.id))

    return {
      card,
      set,
      legality: prepare().legality.get(id)!,
      printings: named.filter((other) => printings.has(other.id)),
      sameName: named.filter((other) => !printings.has(other.id)),
      evolution: getEvolution(card),
    }
  }

  function getEvolution(card: CardDetails['card']): CardDetails['evolution'] {
    const line = evolutionLine(card, prepare().links)
    if (!line.length) return []
    const candidates = addLegality(listExamples(db, line.flat()))
    // A legal printing stands for each name when there is one.
    const example = (name: string) => {
      const named = candidates.filter((other) => other.name === name)
      return named.find((other) => other.legality.status === 'legal') ?? named[0] ?? null
    }
    return line.map((names) =>
      names.map((name) => ({ name, card: name === card.name ? null : example(name) })),
    )
  }

  function getCatalog(): Catalog {
    const counts = new Map<string, number>()
    for (const names of prepare().pokemon.values()) {
      for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return {
      pokemon: [...counts]
        .map(([name, cards]) => ({ name, cards }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
      sets: getSetSummaries(db),
    }
  }

  return {
    search,
    searchGroups,
    list,
    listForDeck,
    listPrintings,
    getCardGroups,
    getDetails,
    getCatalog,
    checkWith,
    getComingRules,
  }
}
