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
}

export interface FormatPeriod {
  from: string
  marks: string[]
  /** Card ids, because bans apply to printings. */
  banned: string[]
}

export interface Legality {
  status: 'legal' | 'not-yet-legal' | 'not-legal'
  reason: string
}
