/** Rules of a format. Dates are written as YYYY-MM-DD. */
export interface Format {
  id: string
  name: string
  /** Each period lasts until the next one starts. */
  periods: FormatPeriod[]
  basicEnergyAlwaysLegal: boolean
  /** Whether a card is legal when another printing of the same card is. */
  reprintsLegal: boolean
  /** A new set is legal on this Friday after its release (2 = second), unless it has its own date. */
  setLegalFriday: number
  /** Ids of sets that tournaments never allow, whatever is printed on their cards. */
  excludedSets: string[]
  /**
   * Card ids that the user's own rules ban, with every printing of each card. Unlike the bans of a
   * period, they say nothing about which printing can stand in for another.
   */
  bannedCards?: string[]
}

export interface FormatPeriod {
  from: string
  marks: string[]
  /** Card ids, because bans apply to printings. */
  banned: string[]
}

/** Other legal marks from a date on, as the user enters them. */
export type RuleChange = Pick<FormatPeriod, 'from' | 'marks'>

/** What the interface shows about a format. */
export interface FormatRules {
  name: string
  /** The date the app uses. */
  today: string
  /** Oldest first. */
  periods: (FormatPeriod & {
    /** Entered by the user, and not part of the app. */
    own: boolean
    /** The marks of the app's own rules, when a change by the user overrides them. */
    official: string[] | null
    state: 'past' | 'current' | 'coming'
  })[]
  /** The marks to choose from. */
  marks: string[]
}

export interface Legality {
  status: 'legal' | 'not-yet-legal' | 'not-legal'
  reason: string
}
