import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compareCards } from '../../src/core/cards/compare'
import type { CardDownload, DownloadOptions } from '../../src/main/cards/download'
import { createCardUpdater } from '../../src/main/cards/update'
import { findCardsByName, getCardCounts, getLegalityData } from '../../src/main/db/cardQueries'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { MAX_LISTED_CHANGES, MAX_MATCHES } from '../../src/shared/api'
import type { Card, CardSet } from '../../src/shared/cards'

const set = (id: string): CardSet => ({
  id,
  name: `Set ${id}`,
  seriesId: 'sv',
  seriesName: 'S&V',
  liveCode: null,
  releaseDate: '2024-03-22',
  legalFrom: null,
  logo: null,
  symbol: null,
})

const card = (number: number, changes: Partial<Card> = {}): Card => ({
  id: `sv05-${number}`,
  setId: 'sv05',
  number: String(number),
  name: `Flabébé ${number}`,
  category: 'Pokemon',
  hp: 30,
  stage: 'Basic',
  evolvesFrom: null,
  retreat: 1,
  mark: 'H',
  rarity: null,
  artist: null,
  trainerType: null,
  energyType: null,
  effect: null,
  image: null,
  types: ['Psychic'],
  attacks: [],
  abilities: [],
  weaknesses: [],
  resistances: [],
  tags: [],
  variants: [],
  ...changes,
})

const CARDS = Array.from({ length: 40 }, (_, index) => card(index + 1))
const data = (cards = CARDS, sets = [set('sv05')]): CardDownload => ({
  sets,
  cards,
  issues: [],
  filled: {},
})

let folder: string
let databases: Databases

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-update-'))
  databases = openDatabases(folder)
})

afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

const updater = (download: (options: DownloadOptions) => Promise<CardDownload>) =>
  createCardUpdater(databases.cards, undefined, download)
const run = (download: CardDownload) => updater(async () => download).run()
const stored = () => getCardCounts(databases.cards)

describe('updating cards', () => {
  it('counts the first download without listing it', async () => {
    const result = await run(data())
    expect(result).toMatchObject({
      status: 'done',
      summary: { first: true, added: 40, changed: 0, removed: 0, changes: [], newSets: [] },
    })
    expect(stored()).toMatchObject({ cards: 40, sets: 1, lastUpdate: { added: 40 } })
  })

  it('reports new, changed and removed cards, and new sets', async () => {
    await run(data())
    const next = [
      ...CARDS.slice(1, -1),
      card(40, { hp: 40 }),
      card(1, { id: 'me01-1', setId: 'me01', name: 'Mega' }),
    ]
    const result = await run(data(next, [set('sv05'), set('me01')]))
    expect(result).toMatchObject({
      status: 'done',
      summary: { first: false, newSets: ['Set me01'], added: 1, changed: 1, removed: 1 },
    })
    expect(stored().lastUpdate?.changes).toEqual([
      { id: 'sv05-40', name: 'Flabébé 40', kind: 'changed' },
      { id: 'me01-1', name: 'Mega', kind: 'added' },
      { id: 'sv05-1', name: 'Flabébé 1', kind: 'removed' },
    ])
  })

  it('reports nothing when nothing changed', async () => {
    await run(data())
    expect(await run(data())).toMatchObject({
      summary: { first: false, added: 0, changed: 0, removed: 0 },
    })
  })

  it('keeps the old cards when the download fails, shrinks or cannot be saved', async () => {
    await run(data())
    const before = stored()
    const failed = await updater(async () => {
      throw new Error('No connection')
    }).run()
    expect(failed).toEqual({ status: 'failed', message: 'No connection' })
    expect(await run(data(CARDS.slice(0, 30)))).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('missing 10 of the 40 cards'),
    })
    // Two cards with the same number break a rule of the database halfway through saving.
    const broken = [...CARDS, card(1, { id: 'sv05-copy' })]
    expect((await run(data(broken))).status).toBe('failed')
    expect(stored()).toEqual(before)
  })

  it('can be cancelled, and then run again', async () => {
    await run(data())
    const before = stored()
    let finish = () => {}
    const slow = updater(async () => {
      await new Promise<void>((resolve) => (finish = resolve))
      return data(CARDS.slice(1))
    })
    const cancelled = slow.run()
    expect(slow.isRunning()).toBe(true)
    slow.cancel()
    finish()
    expect(await cancelled).toEqual({ status: 'cancelled' })
    expect(stored()).toEqual(before)
    expect(slow.isRunning()).toBe(false)

    const again = slow.run()
    finish()
    expect((await again).status).toBe('done')
  })

  it('stops the download itself when cancelled', async () => {
    const slow = updater(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason as Error))
        }),
    )
    const cancelled = slow.run()
    slow.cancel()
    expect(await cancelled).toEqual({ status: 'cancelled' })
  })

  it('passes on the progress of the download', async () => {
    const steps: unknown[] = []
    await createCardUpdater(
      databases.cards,
      (progress) => steps.push(progress),
      async ({ onProgress }) => {
        onProgress?.({ setsDone: 1, setsTotal: 2 })
        return data()
      },
    ).run()
    expect(steps).toEqual([{ setsDone: 1, setsTotal: 2 }])
  })

  it('keeps the things to look at', async () => {
    const issues = [{ kind: 'missing-data' as const, subject: 'sv05-1', message: 'no HP' }]
    await run({ ...data(), issues })
    expect(stored().lastUpdate?.issues).toEqual(issues)
  })

  it('counts every change but lists a limited number', async () => {
    await run(data())
    const extra = Array.from({ length: MAX_LISTED_CHANGES + 1 }, (_, index) => card(index + 41))
    await run(data([...CARDS, ...extra]))
    expect(stored().lastUpdate?.added).toBe(MAX_LISTED_CHANGES + 1)
    expect(stored().lastUpdate?.changes).toHaveLength(MAX_LISTED_CHANGES)
  })

  it('reports stored sets whose release or legal date changed', async () => {
    const [first, second, third] = [set('sv05'), set('sv06'), set('sv07')]
    await run(data(CARDS, [first!, second!, third!]))
    expect(stored().lastUpdate?.redatedSets).toEqual([])
    await run(
      data(CARDS, [
        { ...first!, releaseDate: '2027-01-15' },
        { ...second!, legalFrom: '2024-04-01' },
        third!,
        set('new'),
      ]),
    )
    expect(stored().lastUpdate).toMatchObject({
      newSets: ['Set new'],
      redatedSets: ['Set sv05', 'Set sv06'],
      changed: 0,
    })
  })

  it('reads a summary saved before set dates were compared', () => {
    databases.cards.prepare('INSERT INTO update_log (summary) VALUES (?)').run('{"added":1}')
    expect(stored().lastUpdate).toEqual({ added: 1, redatedSets: [] })
  })

  it('runs once when asked twice', async () => {
    let downloads = 0
    const once = updater(async () => {
      downloads++
      return data()
    })
    const [first, second] = await Promise.all([once.run(), once.run()])
    expect(second).toBe(first)
    expect(downloads).toBe(1)
  })
})

describe('comparing', () => {
  const versions = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: `${index}`, name: 'x', hash: 'a' }))

  it('accepts losing 5% of the cards, but no more', () => {
    expect(compareCards(versions(100), versions(95))).toHaveLength(5)
    expect(() => compareCards(versions(100), versions(94))).toThrow(/missing 6 of the 100/)
  })

  it('counts missing cards even when new ones make up for them', () => {
    const others = versions(100).map((version) => ({ ...version, id: `new-${version.id}` }))
    expect(() => compareCards(versions(100), others)).toThrow(/missing 100.*delete cards\.db/)
  })
})

describe('comparing printings', () => {
  const texts = () => getLegalityData(databases.cards).cards.map(({ gameText }) => gameText)
  const attack = { name: 'Whirl', cost: [], damage: 20, damageSymbol: null, effect: null }

  it('gives only the same Pokémon the same text', async () => {
    const changes: Partial<Card>[] = [
      { hp: 40 },
      { retreat: 2 },
      { types: ['Fire'] },
      { attacks: [attack] },
      { attacks: [{ ...attack, damage: 30 }] },
      { abilities: [{ name: 'Shield', type: 'Ability', effect: null }] },
      { weaknesses: [{ type: 'Metal', value: '×2' }] },
      { resistances: [{ type: 'Metal', value: '-30' }] },
      { tags: ['Tera'] },
    ]
    await run(data([card(1), ...changes.map((change, index) => card(index + 2, change))]))
    expect(new Set(texts()).size).toBe(changes.length + 1)

    await run(
      data(Array.from({ length: 10 }, (_, index) => card(index + 1, { rarity: `${index}` }))),
    )
    expect(new Set(texts()).size).toBe(1)
    expect(findCardsByName(databases.cards, 'flabebe')[0]?.gameText).toBe(texts()[0])
  })

  it('gives other cards no text', async () => {
    await run(data([card(1, { category: 'Trainer' })]))
    expect(texts()).toEqual([null])
  })
})

describe('finding cards', () => {
  const names = (text: string) => findCardsByName(databases.cards, text).map((found) => found.name)

  it('matches the start of words, without accents', async () => {
    await run(data([card(1), card(2, { name: "Boss's Orders" })]))
    expect(names('flabe')).toEqual(['Flabébé 1'])
    expect(names("boss's ord")).toEqual(["Boss's Orders"])
    expect(names('labe')).toEqual([])
  })

  it('returns a limited number of cards', async () => {
    await run(data(Array.from({ length: MAX_MATCHES + 1 }, (_, index) => card(index + 1))))
    expect(names('flabebe')).toHaveLength(MAX_MATCHES)
  })

  it('treats search syntax as plain text', async () => {
    await run(data([card(1)]))
    for (const text of ['"', '*', 'flabebe" OR "x', 'effects : x', '(', '']) {
      expect(names(text)).toEqual([])
    }
  })
})
