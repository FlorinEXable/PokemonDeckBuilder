import type { CardListItem } from './browse'

/** Far more than any deck needs. */
export const MAX_DECK_TEXT = 20_000

/** What a pasted deck contains. Nothing is saved yet. */
export interface ImportPreview {
  /** Every line that is not a heading or a total, in order. */
  lines: ImportLine[]
  /** Differences between the lines and the totals in the text. */
  notices: string[]
}

export interface ImportLine {
  /** Place in the text, from 1. */
  line: number
  text: string
  /** 0 when the line cannot be read. */
  count: number
  /**
   * matched: set code, number and name agree.
   * check: found by name, so another printing than the text says.
   * choose: the name belongs to different cards.
   * unmatched: there is nothing to import.
   */
  status: 'matched' | 'check' | 'choose' | 'unmatched'
  /** What is wrong. Null for a matched line. */
  message: string | null
  /** The suggested card. */
  cardId: string | null
  /** The matched card, or every card with this name, newest first. */
  choices: CardListItem[]
}

export interface ImportCard {
  id: string
  count: number
}

export interface DeckExport {
  text: string
  /** What the text leaves out, or what may go wrong with it. */
  warnings: string[]
}
