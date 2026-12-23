import type { DeckCard } from '../../src/shared/decks'

let next = 1
export const card = (name: string, count: number, changes: Partial<DeckCard> = {}): DeckCard => ({
  id: `tst-${next}`,
  name,
  kind: 'Item',
  setName: 'Test set',
  setCode: 'TST',
  number: String(next++),
  mark: 'H',
  legality: { status: 'legal', reason: 'Regulation mark H is legal' },
  stage: null,
  tags: [],
  evolvesFrom: [],
  attackTypes: [],
  canStart: false,
  hasOtherPrintings: false,
  rarity: null,
  count,
  missing: false,
  ...changes,
})
export const pokemon = (name: string, count: number, stage: string | null = 'Basic') =>
  card(name, count, { kind: 'Pokemon', stage })
export const energy = (count: number) => card('Basic Fire Energy', count, { kind: 'Basic Energy' })
export const missing = (name: string, count: number) =>
  card(name, count, { kind: '', missing: true })

/** Always gives the same numbers for a seed (mulberry32), so a test cannot fail at random. */
export function createRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}
