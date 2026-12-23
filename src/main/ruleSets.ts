import { createBanlistReader } from '../core/banlist'
import type { CardCheck } from '../core/rotation'
import type { Format } from '../shared/legality'
import type { BanEntry } from '../shared/ruleSets'
import { getDataVersion, listBanlistCards } from './db/cardQueries'
import type { Databases } from './db/databases'
import { listRuleSets } from './db/ruleSets'

/** Joins the user's own tournament rules with the stored cards. */
export function createRuleSets({ user, cards }: Pick<Databases, 'user' | 'cards'>) {
  let reader: { version: number; read: ReturnType<typeof createBanlistReader> } | undefined
  let bans: { key: string; ids: string[] } | undefined

  function getReader() {
    const version = getDataVersion(cards)
    if (reader?.version !== version) {
      reader = { version, read: createBanlistReader(listBanlistCards(cards)) }
    }
    return reader.read
  }

  /** Adds the bans of the rule set in use, if there is one. */
  function apply(format: Format): Format {
    const active = listRuleSets(user).find((rules) => rules.active)
    if (!active) return format
    // The legality of every search depends on this, so the list is read only when something changed.
    const key = `${getDataVersion(cards)} ${active.banlist}`
    if (bans?.key !== key) {
      const found = getReader().read(active.banlist)
      bans = { key, ids: [...new Set(found.flatMap((entry) => entry.cards.flatMap(getIds)))] }
    }
    return { ...format, name: active.name, bannedCards: bans.ids }
  }

  /** Tells what a banlist bans. `check` gives the legality in Standard. Saves nothing. */
  function preview(banlist: string, check: CardCheck): BanEntry[] {
    const reader = getReader()
    const isPlayable = (id: string) => (check(id)?.status ?? 'not-legal') !== 'not-legal'
    const found = reader.read(banlist, isPlayable)
    const banned = new Set(found.flatMap((entry) => entry.cards.flatMap(getIds)))
    return found.map((entry) => ({
      ...entry,
      cards: entry.cards.map((card) => ({ ...card, playable: card.ids.some(isPlayable) })),
      exLeft:
        (entry.cards[0] &&
          reader.findEx(entry.cards[0].name).find(({ id }) => !banned.has(id) && isPlayable(id))
            ?.name) ??
        null,
    }))
  }

  return { apply, preview }
}

const getIds = ({ ids }: { ids: string[] }) => ids
