import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CardSources } from '../../src/main/cards/config'
import { downloadCards, type DownloadOptions } from '../../src/main/cards/download'
import { contentHash, saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import type { UpdateSummary } from '../../src/shared/api'

// Small made-up answers in the format of each source.
const CARDS = [
  {
    id: 'sv05-001',
    localId: '001',
    name: 'Flabébé',
    category: 'Pokemon',
    hp: 30,
    types: ['Psychic'],
    stage: 'Basic',
    retreat: 1,
    regulationMark: 'H',
    set: { id: 'sv05' },
    abilities: [{ type: 'Ability', name: 'Petal Shield', effect: 'Prevent <em>all</em> damage.' }],
    attacks: [{ cost: null, name: 'Whirl', effect: 'Discard a {R} Energy.', damage: '20×' }],
    weaknesses: [{ type: 'Metal', value: 'x2' }],
    variants: { normal: true, reverse: true, holo: false, wPromo: false },
  },
  {
    id: 'sv05-002',
    localId: '002',
    name: 'Prism Energy',
    category: 'Energy',
    energyType: 'Normal',
    regulationMark: 'H',
    set: { id: 'sv05' },
  },
  {
    id: 'sv05-003',
    localId: '003',
    name: 'Grass Energy',
    category: 'Energy',
    energyType: 'Normal',
    regulationMark: null,
    set: { id: 'sv05' },
  },
  // The id filter of the source also finds other sets.
  { id: 'sv05-x-1', localId: '1', name: 'Stranger', category: 'Trainer', set: { id: 'sv05-x' } },
]

const REFERENCES = [
  { name: 'Flabébé', supertype: 'Pokémon', subtypes: ['Basic', 'Future'], number: '1', hp: '30' },
  {
    name: 'Prism Energy',
    supertype: 'Energy',
    number: '2',
    rules: ["You can't have more than 1 ACE SPEC card in your deck.", 'Provides every type.'],
  },
]

const SOURCES: CardSources = { series: ['sv'], marks: ['H'], sets: { sv05: { tagSource: 'sv5' } } }

const SUMMARY: UpdateSummary = {
  finishedAt: '2026-12-22T12:00:00.000Z',
  first: true,
  newSets: [],
  redatedSets: [],
  added: 3,
  changed: 0,
  removed: 0,
  changes: [],
  issues: [],
}

type Answers = Record<string, () => Response>

function answers(changes: Answers = {}): Answers {
  return {
    '/series/sv': () =>
      Response.json({ id: 'sv', name: 'S&V', sets: [{ id: 'sv05', cardCount: { total: 3 } }] }),
    '/sets/sv05': () =>
      Response.json({
        id: 'sv05',
        name: 'Temporal Forces',
        releaseDate: '2024-03-22',
        abbreviation: { official: 'TEF' },
      }),
    '/graphql': () => Response.json({ data: { cards: CARDS } }),
    '/sv5.json': () => Response.json(REFERENCES),
    ...changes,
  }
}

function download(
  changes?: Answers,
  signal?: AbortSignal,
  sources = SOURCES,
  extra: Partial<DownloadOptions> = {},
) {
  const routes = Object.entries(answers(changes))
  const fakeFetch = async (url: string | URL | Request) => {
    const route = routes.find(([end]) => String(url).endsWith(end))
    return route ? route[1]() : new Response('', { status: 404 })
  }
  return downloadCards(
    { fetch: fakeFetch as typeof fetch, retryDelayMs: 0, ...(signal && { signal }), ...extra },
    sources,
    [],
  )
}

describe('downloading', () => {
  it('combines both sources', async () => {
    const result = await download()
    expect(result.sets).toMatchObject([
      { id: 'sv05', liveCode: 'TEF', releaseDate: '2024-03-22', seriesName: 'S&V' },
    ])
    expect(result.cards.map((card) => [card.name, card.energyType])).toEqual([
      ['Flabébé', null],
      ['Prism Energy', 'Special'],
      ['Basic Grass Energy', 'Basic'],
    ])
    expect(result.cards[0]).toMatchObject({
      tags: ['Future'],
      weaknesses: [{ type: 'Metal', value: '×2' }],
      attacks: [{ name: 'Whirl', cost: [], damage: 20, damageSymbol: '×' }],
    })
    expect(result.cards[1]?.effect).toBe('Provides every type.')
    expect(result.cards[2]?.types).toEqual(['Grass'])
    expect(result.issues).toMatchObject([{ kind: 'missing-data', subject: 'sv05-002' }])
  })

  it('retries temporary failures', async () => {
    let calls = 0
    const result = await download({
      '/sets/sv05': () =>
        ++calls < 3 ? new Response('', { status: 503 }) : answers()['/sets/sv05']!(),
    })
    expect(calls).toBe(3)
    expect(result.cards).toHaveLength(3)
  })

  it.each([429, 503])('gives up after 3 attempts with status %i', async (status) => {
    let calls = 0
    const busy = () => {
      // Ends a retry loop that does not stop by itself.
      if (++calls > 5) return new Response('', { status: 404 })
      return new Response('', { status })
    }
    await expect(download({ '/sets/sv05': busy })).rejects.toThrow(`status ${status}`)
    expect(calls).toBe(3)
  })

  it('reports progress per set', async () => {
    const steps: unknown[] = []
    const options = { onProgress: (progress: unknown) => steps.push(progress) }
    await download({}, undefined, SOURCES, options)
    expect(steps).toEqual([
      { setsDone: 0, setsTotal: 1 },
      { setsDone: 1, setsTotal: 1 },
    ])
  })

  it('explains a lost connection', async () => {
    const offline = () => {
      throw new TypeError('fetch failed')
    }
    await expect(download({ '/sets/sv05': offline })).rejects.toThrow(
      'Could not reach api.tcgdex.net. Check your internet connection.',
    )
  })

  it('refuses ids that could change a query or address', async () => {
    const sets = [{ id: 'sv05" }) { id', cardCount: { total: 3 } }]
    const unsafe = () => Response.json({ id: 'sv', name: 'S&V', sets })
    await expect(download({ '/series/sv': unsafe })).rejects.toThrow(/unexpected data at sets.0.id/)
  })

  it('refuses an answer that may have been cut off', async () => {
    const full = () => Response.json({ data: { cards: new Array(1_000).fill(CARDS[0]) } })
    await expect(download({ '/graphql': full })).rejects.toThrow(/too large/)
  })

  it('uses our own legal date and card count for a set', async () => {
    const sv05 = { tagSource: 'sv5', legalFrom: '2024-04-05', cards: 4 }
    const result = await download({}, undefined, { ...SOURCES, sets: { sv05 } }).catch(String)
    expect(result).toMatch(/3 of 4 cards/)
    const dated = await download({}, undefined, {
      ...SOURCES,
      sets: { sv05: { ...sv05, cards: 3 } },
    })
    expect(dated.sets[0]?.legalFrom).toBe('2024-04-05')
  })

  it('does not retry or accept malformed data', async () => {
    let calls = 0
    const bad = () => {
      calls++
      return Response.json({ data: { cards: [{ ...CARDS[0], name: '' }] } })
    }
    await expect(download({ '/graphql': bad })).rejects.toThrow(/unexpected data at data.cards.0/)
    expect(calls).toBe(1)
  })

  it('fails when a source reports errors or a file is missing', async () => {
    const failed = () => Response.json({ errors: [{ message: 'no' }], data: null })
    await expect(download({ '/graphql': failed })).rejects.toThrow(/unexpected data/)
    const gone = () => new Response('', { status: 404 })
    await expect(download({ '/sv5.json': gone })).rejects.toThrow(/status 404/)
  })

  it('stops a request that is already running when cancelled', async () => {
    const abort = new AbortController()
    let requests = 0
    const never = (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        requests++
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))
      })
    const options = { fetch: never as typeof fetch, retryDelayMs: 0, signal: abort.signal }
    const result = downloadCards(options, SOURCES, [])
    expect(requests).toBe(1)
    abort.abort()
    await expect(result).rejects.toThrow(/abort/i)
    expect(requests).toBe(1)
  })

  it('stops when cancelled', async () => {
    await expect(download({}, AbortSignal.abort())).rejects.toThrow(/abort/i)
  })
})

describe('storing cards', () => {
  let folder: string
  let databases: Databases

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'deck-builder-cards-'))
    databases = openDatabases(folder)
  })

  afterEach(() => {
    databases.close()
    rmSync(folder, { recursive: true, force: true })
  })

  const all = (sql: string) => databases.cards.prepare(sql).all()
  const count = (table: string) => all(`SELECT COUNT(*) AS n FROM ${table}`)[0]?.['n']

  it('stores every part of a card', async () => {
    saveCards(databases.cards, await download(), SUMMARY)
    expect(all('SELECT name, mark, energy_type FROM cards ORDER BY id')).toEqual([
      { name: 'Flabébé', mark: 'H', energy_type: null },
      { name: 'Prism Energy', mark: 'H', energy_type: 'Special' },
      { name: 'Basic Grass Energy', mark: null, energy_type: 'Basic' },
    ])
    expect(all('SELECT name, cost, damage, damage_symbol FROM attacks')).toEqual([
      { name: 'Whirl', cost: '[]', damage: 20, damage_symbol: '×' },
    ])
    expect(all('SELECT effect FROM abilities')).toEqual([{ effect: 'Prevent all damage.' }])
    expect(all('SELECT tag FROM card_tags')).toEqual([{ tag: 'Future' }])
    expect(all('SELECT variant FROM variants')).toHaveLength(2)
  })

  it('finds names without accents, and Ability text', async () => {
    saveCards(databases.cards, await download(), SUMMARY)
    for (const words of ['flabebe', 'prevent damage']) {
      const search = databases.cards.prepare(
        'SELECT card_id FROM card_search WHERE card_search = ?',
      )
      expect(search.all(words)).toEqual([{ card_id: 'sv05-001' }])
    }
  })

  it('finds Energy codes by the name of the type', async () => {
    saveCards(databases.cards, await download(), SUMMARY)
    expect(all(`SELECT card_id FROM card_search WHERE card_search MATCH '"fire energy"'`)).toEqual([
      { card_id: 'sv05-001' },
    ])
    expect(all('SELECT effect FROM attacks')).toEqual([{ effect: 'Discard a {R} Energy.' }])
  })

  it('replaces old cards completely', async () => {
    const data = await download()
    saveCards(databases.cards, data, SUMMARY)
    saveCards(databases.cards, { ...data, cards: data.cards.slice(1) }, SUMMARY)
    expect(['cards', 'card_search', 'attacks', 'card_tags'].map(count)).toEqual([2, 2, 0, 0])
  })

  it('keeps the old cards when saving fails', async () => {
    const data = await download()
    saveCards(databases.cards, data, SUMMARY)
    const broken = { ...data, cards: [...data.cards.slice(1), data.cards[1]!] }
    expect(() => saveCards(databases.cards, broken, SUMMARY)).toThrow()
    expect(['cards', 'card_search', 'attacks'].map(count)).toEqual([3, 3, 1])
  })

  it('gives a card a new hash only when it changes', async () => {
    const card = (await download()).cards[0]!
    const reordered = Object.fromEntries(Object.entries(card).reverse()) as unknown as typeof card
    expect(contentHash(reordered)).toBe(contentHash(card))
    expect(contentHash({ ...card, hp: 40 })).not.toBe(contentHash(card))
  })
})
