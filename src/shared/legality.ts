/** Rules of a format. Dates are written as YYYY-MM-DD. */
export interface Format {
  id: string
  name: string
  /** Each period lasts until the next one starts. */
  periods: FormatPeriod[]
  basicEnergyAlwaysLegal: boolean
  trainerReprintsLegal: boolean
  /** Days from a set's release until tournaments allow it, unless the set has its own date. */
  setLegalDelayDays: number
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
