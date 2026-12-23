import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addPrices, groupPrices, printingPrice } from '../../src/core/prices'
import { createCardBrowser } from '../../src/main/cards/browse'
import { createPriceDownloader } from '../../src/main/cards/priceDownload'
import { toPrices } from '../../src/main/cards/tcgdex'
import { createCollectionStore } from '../../src/main/collection'
import { getVariants } from '../../src/main/db/browseQueries'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { getPriceCounts, getPrices, savePrices } from '../../src/main/db/prices'
import { createDeckStore } from '../../src/main/decks'
import { getFormat } from '../../src/main/formats'
import { createPriceStore } from '../../src/main/prices'
import type { UpdateSummary } from '../../src/shared/api'
import type { Card } from '../../src/shared/cards'
import type { PriceVersion } from '../../src/shared/prices'

const DAY = '2026-12-23'
const version = (
  variant: string,
  cents: number | null,
  special: Partial<PriceVersion> = {},
): PriceVersion => ({
  variant,
  foil: '',
  stamp: '',
  price: cents === null ? null : { cents, date: DAY },
  ...special,
})

/** Figures as the source sends them: a missing trend is 0. */
const market = (idProduct: number, trend: number, holo = 0) => ({
  cardmarket: {
    unit: 'EUR' as const,
    updated: `${DAY}T10:14:08.878Z`,
    idProduct,
    trend,
    'trend-holo': holo,
  },
})

describe('prices of the source', () => {
  const read = (raw: Omit<Parameters<typeof toPrices>[0], 'id'>) =>
    toPrices({ id: 'x', ...raw }).map(({ variant, foil, stamp, price }) => [
      [variant, foil, stamp].filter(Boolean).join(' '),
      price?.cents ?? null,
    ])

  it('tells variants and special foils apart', () => {
    // Exeggcute, SV08.5 001, on 2026-12-23.
    const base = market(805390, 0.02, 0.11)
    expect(
      read({
        pricing: base,
        variants_detailed: [
          { type: 'normal', size: 'standard', pricing: base },
          { type: 'reverse', size: 'standard', pricing: base },
          { type: 'reverse', size: 'standard', foil: 'pokeball', pricing: market(1, 0.25, 0.39) },
          { type: 'reverse', size: 'standard', foil: 'masterball', pricing: market(2, 0, 1.76) },
        ],
      }),
    ).toEqual([
      ['normal', 2],
      ['reverse', 11],
      ['reverse pokeball', 39],
      ['reverse masterball', 176],
    ])
  })

  it('takes a trend of 0 as unknown, and never the normal price for a reverse holo', () => {
    const base = market(1, 0.04)
    const variants_detailed = [
      { type: 'normal', pricing: base },
      { type: 'reverse', pricing: base },
      // A product of its own has only one kind of card, so its plain figure is right.
      { type: 'reverse', foil: 'cosmos', pricing: market(2, 0.37) },
      { type: 'holo', pricing: market(3, 0) },
    ]
    expect(read({ variants_detailed })).toEqual([
      ['normal', 4],
      ['reverse', null],
      ['reverse cosmos', 37],
      ['holo', null],
    ])
  })

  it('uses the price of the card only when no version has its own, and only for plain ones', () => {
    const variants_detailed = [
      { type: 'normal' },
      { type: 'reverse' },
      { type: 'holo', stamp: ['staff', 'set-logo'] },
    ]
    const pricing = market(1, 0.04, 0.14)
    expect(read({ pricing, variants_detailed })).toEqual([
      ['normal', 4],
      ['reverse', 14],
      ['holo staff set-logo', null],
    ])
    const own = [...variants_detailed.slice(0, 2), { type: 'holo', pricing: market(2, 5) }]
    expect(read({ pricing, variants_detailed: own })).toEqual([
      ['normal', null],
      ['reverse', null],
      ['holo', 500],
    ])
  })

  it('leaves out oversized cards, and keeps the cheaper of two equal versions', () => {
    const variants_detailed = [
      { type: 'holo', size: 'jumbo', pricing: market(1, 0.5) },
      { type: 'holo', size: 'standard', pricing: market(2, 47) },
      { type: 'holo', size: 'standard', pricing: market(3, 0.12) },
      { type: 'holo', size: 'standard', pricing: null },
    ]
    expect(read({ variants_detailed })).toEqual([['holo', 12]])
    expect(read({})).toEqual([])
  })
})

describe('price rules', () => {
  it('prices a variant by its plain version', () => {
    const special = [
      version('reverse', 600, { foil: 'masterball' }),
      version('reverse', 40, { foil: 'pokeball' }),
    ]
    const priceOf = (versions: PriceVersion[]) => groupPrices(versions)[0]!.price?.cents
    expect(priceOf([...special, version('reverse', 50)])).toBe(50)
    // Without a plain version, the cheapest foil.
    expect(priceOf(special)).toBe(40)
    // A plain version without a price stays unknown.
    expect(priceOf([...special, version('reverse', null)])).toBeUndefined()
  })

  it('lists variants without a price, in the usual order', () => {
    expect(
      groupPrices([version('reverse', 5)], ['reverse', 'normal']).map(({ variant, price }) => [
        variant,
        price?.cents,
      ]),
    ).toEqual([
      ['normal', undefined],
      ['reverse', 5],
    ])
  })

  it('takes the cheapest variant of a printing', () => {
    expect(printingPrice([version('normal', 9), version('reverse', 4)])?.cents).toBe(4)
    expect(printingPrice([version('normal', null), version('reverse', 4)])?.cents).toBe(4)
    expect(printingPrice([version('normal', null)])).toBeNull()
    expect(printingPrice([])).toBeNull()
  })

  it('counts copies without a price instead of adding zero', () => {
    expect(
      addPrices([
        { name: 'A', count: 3, price: { cents: 10, date: '2026-12-20' } },
        { name: 'B', count: 2, price: null },
        { name: 'B', count: 1, price: null },
        { name: 'C', count: 1, price: { cents: 5, date: DAY } },
        { name: 'D', count: 0, price: null },
      ]),
    ).toEqual({
      cents: 35,
      priced: 4,
      unknown: 3,
      unknownNames: ['B'],
      dates: { from: '2026-12-20', to: DAY },
    })
  })
})

const SET = {
  id: 'mid',
  name: 'Set mid',
  seriesId: 'sv',
  seriesName: 'S&V',
  liveCode: 'MID',
  releaseDate: '2024-03-22',
  legalFrom: null,
  logo: null,
  symbol: null,
}
const item = (id: string, name: string, changes: Partial<Card> = {}): Card => ({
  id,
  setId: id.split('-')[0]!,
  number: id.split('-')[1]!,
  name,
  category: 'Trainer',
  hp: null,
  stage: null,
  evolvesFrom: null,
  retreat: null,
  mark: 'H',
  rarity: null,
  artist: null,
  trainerType: 'Item',
  energyType: null,
  effect: null,
  image: null,
  types: [],
  attacks: [],
  abilities: [],
  weaknesses: [],
  resistances: [],
  tags: [],
  variants: ['normal'],
  ...changes,
})

let folder: string
let databases: Databases
let updates = 0
const save = (cards: Card[]) =>
  saveCards(
    databases.cards,
    { sets: [SET, { ...SET, id: 'mfb', name: 'My First Battle', liveCode: 'MFB' }], cards },
    { updates: ++updates } as never as UpdateSummary,
  )
const setPrices = (prices: Record<string, PriceVersion[]>, checkedAt = `${DAY}T12:00:00.000Z`) =>
  savePrices(
    databases.cards,
    Object.entries(prices).map(([cardId, versions]) => ({ cardId, versions })),
    checkedAt,
  )

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-prices-'))
  databases = openDatabases(folder)
})
afterEach(() => {
  databases.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('stored prices', () => {
  const stored = (id: string) => getPrices(databases.cards, [id]).get(id)

  it('stay after a card update, but not for a card that left', () => {
    save([item('mid-1', 'Ball'), item('mid-2', 'Net')])
    setPrices({ 'mid-1': [version('normal', 5)], 'mid-2': [version('normal', 6)] })
    save([item('mid-1', 'Ball', { rarity: 'Rare' })])
    expect(stored('mid-1')).toEqual([version('normal', 5)])
    expect(stored('mid-2')).toBeUndefined()
  })

  it('keep the last known price with its date when the source loses it', () => {
    save([item('mid-1', 'Ball')])
    const old = { cents: 5, date: '2026-11-01' }
    setPrices({ 'mid-1': [version('normal', 0, { price: old }), version('holo', 9)] })
    setPrices({ 'mid-1': [version('normal', null)] })
    // The holo version no longer exists in the source.
    expect(stored('mid-1')).toEqual([version('normal', 0, { price: old })])
    setPrices({ 'mid-1': [] })
    expect(stored('mid-1')).toHaveLength(1)
    setPrices({ 'mid-1': [version('normal', 7)] })
    expect(stored('mid-1')).toEqual([version('normal', 7)])
  })

  it('tell a card without prices from one that was never checked', () => {
    save([item('mid-1', 'Ball'), item('mid-2', 'Net')])
    setPrices({ 'mid-1': [] })
    expect(stored('mid-1')).toEqual([])
    expect(stored('mid-2')).toBeUndefined()
    expect(getPriceCounts(databases.cards)).toEqual({ cards: 2, priced: 0, dates: null })
  })

  it('are added to the data of the previous app version, which keeps its cards', () => {
    const old = join(folder, 'old')
    const before = openDatabases(old, { cards: cardsMigrations.slice(0, 3), user: userMigrations })
    before.cards.exec(
      `INSERT INTO sets (id, name, series_id, series_name) VALUES ('a','A','s','S')`,
    )
    before.close()
    const upgraded = openDatabases(old)
    expect(upgraded.cards.prepare('SELECT name FROM sets').all()).toEqual([{ name: 'A' }])
    expect(getPriceCounts(upgraded.cards).priced).toBe(0)
    upgraded.close()
  })
})

describe('the price download', () => {
  const ids = Array.from({ length: 120 }, (_, index) => `mid-${index + 1}`)
  const answer = (cents = 0.05) =>
    Response.json({
      id: 'x',
      pricing: market(1, cents),
      variants_detailed: [{ type: 'normal', pricing: market(1, cents) }],
    })
  const idOf = (url: unknown) => decodeURIComponent(String(url).split('/').at(-1)!)
  const start = (
    respond: (id: string) => Response | Promise<Response>,
    time = `${DAY}T12:00:00Z`,
  ) => {
    const asked: string[] = []
    const progress = vi.fn()
    const request = async (url: unknown) => {
      asked.push(idOf(url))
      return respond(idOf(url))
    }
    const job = createPriceDownloader(
      databases.cards,
      progress,
      { fetch: request as typeof fetch, retryDelayMs: 0 },
      () => new Date(time),
    )
    return { job, asked, progress }
  }
  const priced = () => getPriceCounts(databases.cards).priced

  beforeEach(() => save(ids.map((id) => item(id, `Card ${id}`))))

  it('saves every card, and asks again only after some hours', async () => {
    const first = start(() => answer())
    expect(await first.job.run()).toEqual({ status: 'done', checked: 120, failed: 0 })
    expect(first.progress).toHaveBeenLastCalledWith({ done: 120, total: 120 })
    expect(getPriceCounts(databases.cards)).toEqual({
      cards: 120,
      priced: 120,
      dates: { from: DAY, to: DAY },
    })

    const soon = start(() => answer(), `${DAY}T23:59:00Z`)
    expect(await soon.job.run()).toEqual({ status: 'done', checked: 0, failed: 0 })
    expect(soon.asked).toEqual([])
    const later = start(() => answer(0.07), '2026-12-24T00:00:00Z')
    expect(await later.job.run()).toMatchObject({ checked: 120 })
    expect(getPrices(databases.cards, ['mid-1']).get('mid-1')![0]!.price?.cents).toBe(7)
    // A clock that was wrong must not block the download for ever.
    expect(await start(() => answer()).job.run()).toMatchObject({ checked: 120 })
  })

  it('keeps what it has when it is stopped, and continues with the rest', async () => {
    let count = 0
    const first = start(() => {
      if (++count === 71) first.job.cancel()
      return answer()
    })
    expect(await first.job.run()).toEqual({ status: 'cancelled' })
    const saved = priced()
    expect(saved).toBeGreaterThan(50)
    expect(saved).toBeLessThan(120)

    const second = start(() => answer())
    expect(await second.job.run()).toEqual({ status: 'done', checked: 120 - saved, failed: 0 })
    expect(second.asked).toHaveLength(120 - saved)
    expect(second.progress).toHaveBeenNthCalledWith(1, { done: saved, total: 120 })
    expect(priced()).toBe(120)
  })

  it('has saved everything as soon as it is cancelled, because the app may close', async () => {
    let count = 0
    const { job } = start((id) => (++count > 20 ? new Promise(() => {}) : answer(id ? 1 : 1)))
    void job.run()
    await vi.waitFor(() => expect(count).toBeGreaterThan(20))
    job.cancel()
    expect(priced()).toBe(20)
  })

  it('gives up without a connection, and keeps the old prices', async () => {
    setPrices({ 'mid-1': [version('normal', 5)] }, '2026-01-01T00:00:00.000Z')
    const { job } = start(() => {
      throw new TypeError('fetch failed')
    })
    expect(await job.run()).toEqual({
      status: 'failed',
      message: expect.stringContaining('Check your internet connection'),
    })
    expect(priced()).toBe(1)
  })

  it('goes on after many cards in a row that the source does not have', async () => {
    // More than the failures after which a lost connection stops the download.
    const absent = new Set(ids.slice(0, 40))
    const { job } = start((id) => (absent.has(id) ? new Response('', { status: 404 }) : answer()))
    expect(await job.run()).toEqual({ status: 'done', checked: 80, failed: 40 })
    expect(priced()).toBe(80)
  })

  it('saves nothing for cards that a card update removes meanwhile', async () => {
    let count = 0
    const { job } = start(() => {
      if (++count === 5) save(ids.slice(0, 20).map((id) => item(id, `Card ${id}`)))
      return answer()
    })
    expect(await job.run()).toMatchObject({ status: 'done' })
    expect(getPriceCounts(databases.cards)).toMatchObject({ cards: 20, priced: 20 })
    expect(getPrices(databases.cards, ids).size).toBe(20)
  })

  it('counts single failures and tries those cards again next time', async () => {
    const broken = ['mid-3', 'mid-50', 'mid-90']
    const respond = (id: string) => {
      if (id === 'mid-3') return new Response('', { status: 404 })
      // Not euros, and not a price.
      if (id === 'mid-50') {
        const pricing = { cardmarket: { ...market(1, 2).cardmarket, unit: 'USD' } }
        return Response.json({ id, pricing })
      }
      return id === 'mid-90' ? Response.json({ id, pricing: market(1, -1) }) : answer()
    }
    expect(await start(respond).job.run()).toEqual({ status: 'done', checked: 117, failed: 3 })
    const next = start(() => answer())
    await next.job.run()
    expect(next.asked.sort()).toEqual(broken.sort())
  })

  it('stops when prices cannot be saved', async () => {
    databases.cards.exec(`CREATE TRIGGER full BEFORE INSERT ON prices
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`)
    const { job, asked } = start(() => answer())
    expect(await job.run()).toEqual({ status: 'failed', message: 'disk full' })
    expect(asked.length).toBeLessThan(120)
  })
})

describe('prices of cards and decks', () => {
  let decks: ReturnType<typeof createDeckStore>
  let collection: ReturnType<typeof createCollectionStore>
  let prices: ReturnType<typeof createPriceStore>

  /** Ball has two legal printings and a cheaper one that the format refuses. */
  const CARDS = [
    item('mid-1', 'Ball', { variants: ['normal', 'reverse'] }),
    item('mid-2', 'Ball'),
    item('mfb-3', 'Ball'),
    item('mid-4', 'Net'),
    item('mid-5', 'Basic Fire Energy', {
      category: 'Energy',
      energyType: 'Basic',
      trainerType: null,
    }),
    item('mid-6', 'Rope'),
  ]
  const PRICES = {
    'mid-1': [version('normal', 500), version('reverse', 700)],
    'mid-2': [version('normal', 20)],
    'mfb-3': [version('normal', 1)],
    'mid-4': [version('normal', null)],
    'mid-5': [version('normal', 3)],
  }

  beforeEach(() => {
    save(CARDS)
    const browser = createCardBrowser(
      databases.cards,
      () => getFormat('standard'),
      () => DAY,
    )
    decks = createDeckStore(databases.user, browser.listForDeck, () => [])
    prices = createPriceStore(databases.cards, {
      list: browser.list,
      getVariants: (id) => getVariants(databases.cards)[id] ?? [],
      getCardGroups: browser.getCardGroups,
    })
    collection = createCollectionStore(
      databases.user,
      {
        list: browser.list,
        getVariants: () => getVariants(databases.cards),
        getCardGroups: browser.getCardGroups,
        listPrintings: browser.listPrintings,
        getPrice: prices.getNeeds,
      },
      decks.listCardLists,
    )
  })
  const deck = (counts: Record<string, number>) =>
    decks.importCards(
      'Deck',
      Object.entries(counts).map(([id, count]) => ({ id, count })),
    )
  const priceOf = (id: number) => prices.getDeck(decks.get(id)!.cards)

  it('has none before the first download', () => {
    const id = deck({ 'mid-1': 1 })
    expect(prices.getCard('mid-1')).toBeNull()
    expect(priceOf(id)).toBeNull()
    expect(collection.getNeeds(id)!.price).toBeNull()
  })

  it('shows every variant of a card', () => {
    setPrices({ 'mid-1': [version('reverse', 700)] })
    expect(prices.getCard('mid-1')).toMatchObject([
      { variant: 'normal', price: null },
      { variant: 'reverse', price: { cents: 700, date: DAY } },
    ])
  })

  it('adds up a deck with its printings and with the cheapest ones', () => {
    setPrices(PRICES)
    const id = deck({ 'mid-1': 3, 'mid-4': 2, 'mid-5': 10, 'mid-6': 1 })
    expect(priceOf(id)).toEqual({
      listed: {
        cents: 3 * 500 + 10 * 3,
        priced: 13,
        unknown: 3,
        unknownNames: ['Net', 'Rope'],
        dates: { from: DAY, to: DAY },
      },
      // Never the printing from My First Battle.
      cheapest: expect.objectContaining({ cents: 3 * 20 + 10 * 3, priced: 13, unknown: 3 }),
    })
  })

  it('uses a refused printing only as itself', () => {
    setPrices(PRICES)
    const id = deck({ 'mfb-3': 1 })
    expect(priceOf(id)).toMatchObject({ listed: { cents: 1 }, cheapest: { cents: 20 } })
    databases.cards.exec(`UPDATE prices SET cents = NULL WHERE card_id LIKE 'mid-%'`)
    expect(priceOf(id)).toMatchObject({ listed: { cents: 1 }, cheapest: { cents: 1 } })
  })

  it('finds a price in another printing when the one in the deck has none', () => {
    setPrices({ ...PRICES, 'mid-1': [version('normal', null)] })
    expect(priceOf(deck({ 'mid-1': 2 }))).toMatchObject({
      listed: { cents: 0, priced: 0, unknown: 2, dates: null },
      cheapest: { cents: 40, unknown: 0 },
    })
  })

  it('has no price for a card that left the card data', () => {
    setPrices(PRICES)
    const id = deck({ 'mid-1': 2, 'mid-2': 1 })
    save(CARDS.slice(1))
    expect(priceOf(id)).toMatchObject({
      listed: { cents: 20, unknown: 2 },
      cheapest: { cents: 20, unknown: 2 },
    })
  })

  it('prices only the missing copies of a deck that mixes owned and unowned cards', () => {
    setPrices(PRICES)
    const id = deck({ 'mid-1': 3, 'mid-2': 1, 'mid-4': 1, 'mid-5': 10, 'mid-6': 1 })
    collection.change('mid-1', 'reverse', 1)
    collection.change('mid-6', 'normal', 1)
    const { cards, price } = collection.getNeeds(id)!
    expect(cards.map(({ name, missing }) => [name, missing])).toEqual([
      ['Ball', 3],
      ['Net', 1],
      ['Rope', 0],
    ])
    expect(price).toMatchObject({
      listed: { cents: 2 * 500 + 20, priced: 3, unknown: 1, unknownNames: ['Net'] },
      cheapest: { cents: 3 * 20, priced: 3, unknown: 1 },
      cards: [
        {
          listed: { cents: 1020 },
          cheapest: { setCode: 'MID', number: '2', price: { cents: 20, date: DAY } },
        },
        { listed: { cents: 0, unknown: 1 }, cheapest: null },
        null,
      ],
    })
  })
})
