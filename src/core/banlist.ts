import type { BanEntry, BannedCard } from '../shared/ruleSets'
import { deckNameKey, nameKey } from './cards/normalize'

/** What a banlist can say about a printing. */
export interface BanlistCard {
  id: string
  name: string
  /** The names of its Abilities and attacks. */
  moves: string[]
}

export type ReadEntry = Omit<BanEntry, 'cards' | 'exLeft'> & {
  cards: Omit<BannedCard, 'playable'>[]
}

const MAX_SUGGESTIONS = 5
const BULLET = /^[\s*•·–—-]*(?:\d+[.)]\s+)?/
/** The title of a list, which can have cards after it. No card has a name that starts like this. */
const TITLE = /^ban(?:s|ned|list)?\b(?:[\s-]+(?:list|pok[eé]mon|cards?)\b)*[\s:–—-]*/i
const WITH_MOVE = /^(.*\S)\s*\(([^()]+)\)$/

/**
 * Reads banlists: one card per line, or several with " / " between them. A name bans every card with
 * exactly that name, in all printings. An Ability or attack in brackets bans only the cards that have
 * it, as in "Banette (Hide 'n' Sneak)". Other names are only suggested, never banned by a guess.
 */
export function createBanlistReader(cards: readonly BanlistCard[]) {
  const byName = new Map<string, BanlistCard[]>()
  for (const card of cards) {
    const key = deckNameKey(card.name)
    const group = byName.get(key)
    if (group) group.push(card)
    else byName.set(key, [card])
  }
  const names = [...byName.values()].map(([first]) => ({
    name: first!.name,
    key: nameKey(first!.name),
  }))

  /** `isPlayable` tells which printings Standard allows. */
  function read(text: string, isPlayable: (id: string) => boolean = () => true): ReadEntry[] {
    return splitEntries(text).map((entry) => ({ ...entry, ...find(entry.text, isPlayable) }))
  }

  function find(
    text: string,
    isPlayable: (id: string) => boolean,
  ): Pick<ReadEntry, 'cards' | 'suggestions'> {
    // Some names have brackets of their own.
    const whole = byName.get(deckNameKey(text))
    if (whole) return { cards: groupCards(whole, isPlayable), suggestions: [] }

    const [, name, move] = WITH_MOVE.exec(text) ?? [undefined, text, undefined]
    const named = byName.get(deckNameKey(name!))
    if (named) {
      const all = groupCards(named, isPlayable)
      const found = all.filter((card) => hasMove(card, move!))
      if (found.length) return { cards: found, suggestions: [] }
      const suggestions = all.flatMap(({ only }) => only ?? [])
      return { cards: [], suggestions: suggestions.length ? suggestions : [named[0]!.name] }
    }

    let similar = findSimilar(name!)
    if (move !== undefined) {
      const exact = similar.filter((other) =>
        byName.get(deckNameKey(other))!.some((card) => hasMove(card, move)),
      )
      if (exact.length) similar = exact.map((other) => `${other} (${move})`)
    }
    return { cards: [], suggestions: similar.slice(0, MAX_SUGGESTIONS) }
  }

  /** Longer names that end with this one, such as those with an owner. Otherwise, typing errors. */
  function findSimilar(name: string): string[] {
    const key = nameKey(name)
    if (key.length < 3) return []
    const longer = names.filter(
      (other) => other.key.endsWith(key) || other.key.endsWith(`${key}ex`),
    )
    if (longer.length) return longer.map((other) => other.name)
    const limit = key.length < 6 ? 1 : 2
    const near = names
      .map((other) => ({ ...other, distance: editDistance(key, other.key, limit) }))
      .filter(({ distance }) => distance <= limit)
    const best = Math.min(...near.map(({ distance }) => distance))
    return near.filter(({ distance }) => distance === best).map((other) => other.name)
  }

  /** The "ex" that a name without it does not ban. */
  function findEx(name: string): BanlistCard[] {
    return byName.get(nameKey(`${name} ex`)) ?? []
  }

  return { read, findEx }
}

function splitEntries(text: string): Pick<ReadEntry, 'start' | 'end' | 'text'>[] {
  const entries: Pick<ReadEntry, 'start' | 'end' | 'text'>[] = []
  let lineStart = 0
  for (const line of text.split('\n')) {
    const bullet = BULLET.exec(line)![0].length
    const title = TITLE.exec(line.slice(bullet))?.[0].length ?? 0
    let start = lineStart + bullet + title
    const body = line.slice(bullet + title)
    lineStart += line.length + 1
    // The separators are kept, to know where each part starts.
    for (const [index, part] of body.split(/(\s+\/\s+)/).entries()) {
      const entry = part.trimEnd()
      if (index % 2 === 0 && entry) entries.push({ start, end: start + entry.length, text: entry })
      start += part.length
    }
  }
  return entries
}

/** Joins the printings of each card. The moves tell cards with the same name apart. */
function groupCards(
  cards: readonly BanlistCard[],
  isPlayable: (id: string) => boolean,
): ReadEntry['cards'] {
  const groups = new Map<string, { name: string; moves: string[]; ids: string[] }>()
  for (const { id, name, moves } of cards) {
    const key = moves.map(nameKey).join('|')
    const group = groups.get(key)
    if (group) group.ids.push(id)
    else groups.set(key, { name, moves, ids: [id] })
  }
  const all = [...groups.values()]
  // Banning a card that cannot be played anyway changes nothing.
  const playable = all.filter(({ ids }) => ids.some(isPlayable))
  return all.map((card) => {
    const others = playable.filter((other) => other !== card)
    const own = card.moves.find((move) => !others.some((other) => hasMove(other, move)))
    return { ...card, only: own && all.length > 1 ? `${card.name} (${own})` : null }
  })
}

const hasMove = ({ moves }: Pick<BanlistCard, 'moves'>, move: string) =>
  moves.some((other) => nameKey(other) === nameKey(move))

/** How many letters must be added, removed or changed. Not exact above `limit`. */
function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const change = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      current.push(Math.min(change, previous[j]! + 1, current[j - 1]! + 1))
    }
    previous = current
  }
  return previous[b.length]!
}
