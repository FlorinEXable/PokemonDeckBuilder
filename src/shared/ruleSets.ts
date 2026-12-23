/** Characters in a banlist. */
export const MAX_BANLIST = 20_000

/** Rules of a tournament that bans cards on top of Standard. */
export interface RuleSet {
  id: number
  name: string
  /** The banlist as the user wrote it. See `createBanlistReader`. */
  banlist: string
  /** Whether the whole app follows these rules now. At most one rule set is in use. */
  active: boolean
}

/** One card that a banlist names, with all that it matches. */
export interface BanEntry {
  /** Where it is in the text, to replace it. */
  start: number
  end: number
  /** As it is written, without the bullet. */
  text: string
  /** Different cards with this name. Empty when nothing is banned by it. */
  cards: BannedCard[]
  /** What could be meant when it matches nothing. Each one can replace `text`. */
  suggestions: string[]
  /** The "ex" with the same name, when it can be played and is not banned. */
  exLeft: string | null
}

export interface BannedCard {
  name: string
  /** Its Abilities and attacks, which tell cards with the same name apart. */
  moves: string[]
  /** The ids of its printings. */
  ids: string[]
  /**
   * Text that bans this card, but no other one with the same name that Standard allows. Null when
   * that is not possible.
   */
  only: string | null
  /** Whether Standard allows it, now or soon. */
  playable: boolean
}
