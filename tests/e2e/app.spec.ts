import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test'

// Set DECK_BUILDER_EXE to test a packaged build instead of the files in out/.
const executablePath = process.env['DECK_BUILDER_EXE']
// Set DECK_BUILDER_SHOW to 1 to watch the tests. Otherwise their windows stay out of sight.
const outOfSight = process.env['DECK_BUILDER_SHOW'] === '1' ? '0' : '1'

let folder: string
let app: ElectronApplication | undefined

async function launch() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  )
  app = await electron.launch({
    ...(executablePath ? { executablePath, args: [] } : { args: ['.'] }),
    env: { ...env, DECK_BUILDER_DATA: folder, DECK_BUILDER_OUT_OF_SIGHT: outOfSight },
  })
  return app.firstWindow()
}

test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-e2e-'))
})

test.afterEach(async () => {
  await app?.close()
  app = undefined
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

/** A Basic Pokémon, unless it says otherwise. The names are those of the main source. */
interface FakeCard {
  localId: string
  name: string
  hp?: number
  regulationMark: string
  rarity?: string
  category?: string
  energyType?: string
  trainerType?: string
  effect?: string
  stage?: string
  evolveFrom?: string
  types?: string[]
  attacks?: { name: string; cost: string[]; damage?: number | string; effect?: string }[]
  weaknesses?: { type: string; value: string }[]
  resistances?: { type: string; value: string }[]
  abilities?: { type: string; name: string; effect: string }[]
  variants?: { normal: boolean; reverse: boolean; holo: boolean; wPromo: boolean }
  /** Cardmarket trends in euros. The source writes 0 for an unknown one. */
  trend?: { normal?: number; reverse?: number; masterBall?: number }
  /** Only the second source has this tag. */
  tera?: boolean
}

/**
 * Replaces the internet inside the app. Without `cards`, there is no connection. The sets have a
 * code for Pokémon TCG Live only when `withCodes` is true.
 */
async function fakeInternet(cards?: FakeCard[], withCodes = false) {
  await app!.evaluate(
    (_electron, { cards, withCodes }) => {
      const picture = 'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v3AgAA='
      globalThis.fetch = async (input) => {
        if (!cards) throw new TypeError('fetch failed')
        const url = String(input)
        if (url.endsWith('/high.webp')) return new Response(Buffer.from(picture, 'base64'))
        if (url.endsWith('/series/sv') || url.endsWith('/series/me')) {
          const id = url.slice(-2)
          const set = id === 'sv' ? 'sv05' : 'me01'
          const sets = [{ id: set, cardCount: { total: set === 'sv05' ? cards.length : 1 } }]
          return Response.json({ id, name: id, sets })
        }
        if (url.includes('/en/cards/')) {
          const card = cards.find(({ localId }) => url.endsWith(`/cards/sv05-${localId}`))
          if (!card?.trend) return Response.json({ id: 'x', pricing: null, variants_detailed: [] })
          const market = (idProduct: number, trend = 0, holo = 0) => ({
            cardmarket: {
              unit: 'EUR',
              updated: '2026-12-23T10:14:08.878Z',
              idProduct,
              trend,
              'trend-holo': holo,
            },
          })
          const { normal, reverse, masterBall } = card.trend
          const base = market(1, normal, reverse)
          return Response.json({
            id: 'x',
            pricing: base,
            variants_detailed: [
              { type: 'normal', size: 'standard', pricing: base },
              { type: 'reverse', size: 'standard', pricing: base },
              ...(masterBall
                ? [{ type: 'reverse', foil: 'masterball', pricing: market(2, 0, masterBall) }]
                : []),
            ],
          })
        }
        if (url.includes('/sets/')) {
          const id = url.slice(-4)
          const abbreviation = withCodes ? { official: id === 'sv05' ? 'TEF' : 'MEG' } : null
          return Response.json({ id, name: `Set ${id}`, releaseDate: '2024-03-22', abbreviation })
        }
        if (url.endsWith('/sv5.json') || url.endsWith('/me1.json')) {
          const tera = url.endsWith('/sv5.json') ? cards.filter((card) => card.tera) : []
          return Response.json([
            { name: 'Other', supertype: 'Trainer', number: '999' },
            ...tera.map(({ name, localId }) => ({
              name,
              supertype: 'Pokémon',
              subtypes: ['Basic', 'Tera'],
              number: localId,
            })),
          ])
        }
        if (url.endsWith('/graphql'))
          return Response.json({
            data: {
              cards: [
                ...cards.map((card) => ({
                  category: 'Pokemon',
                  stage: 'Basic',
                  ...card,
                  id: `sv05-${card.localId}`,
                  image: 'https://example.test/' + card.localId,
                  set: { id: 'sv05' },
                })),
                {
                  id: 'me01-001',
                  localId: '001',
                  name: 'Mega',
                  category: 'Trainer',
                  set: { id: 'me01' },
                },
              ],
            },
          })
        return new Response('', { status: 404 })
      }
    },
    { cards, withCodes },
  )
}

// Different HP, so the first is not legal as a reprint of the second.
const PIKACHU = [
  { localId: '101', name: 'Pikachu', hp: 70, regulationMark: 'G' },
  { localId: '190', name: 'Pikachu', hp: 50, regulationMark: 'H' },
]

test('downloads cards, then works offline and after a failed update', async () => {
  let page = await launch()
  await expect(page.getByTestId('card-count')).toContainText('no cards on this PC yet')
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('card-count')).toHaveText('3 cards from 2 sets are on this PC.')
  await expect(page.getByTestId('last-update')).toContainText('First download: 3 cards.')

  const search = async () => {
    await page.getByRole('button', { name: 'Browse cards' }).click()
    // Emptied first, so that this is always a new search.
    await page.getByLabel('Search cards').fill('')
    await page.getByLabel('Search cards').fill('pika')
    await expect(page.getByTestId('result-count')).toHaveText('2 cards')
  }
  const check = async () => {
    await search()
    const legality = (id: string, label: string) =>
      page.getByTestId(id).getByText(label, { exact: true })
    await expect(legality('sv05-101', 'Not legal')).toHaveAttribute(
      'title',
      'Regulation mark G is not legal',
    )
    await expect(legality('sv05-190', 'Legal')).toHaveAttribute(
      'title',
      'Regulation mark H is legal',
    )
    for (const id of ['sv05-101', 'sv05-190']) {
      const picture = page.getByTestId(id).locator('img')
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
    }
  }
  // Pictures that fail without a connection are tried again by the next search.
  await fakeInternet()
  await search()
  await expect(page.getByText('No picture available')).toHaveCount(2, { timeout: 15_000 })
  await fakeInternet(PIKACHU)
  await check()
  await app?.close()

  page = await launch()
  await fakeInternet()
  // Stored cards open the browser at once.
  await expect(page.getByTestId('result-count')).toHaveText('3 cards')
  await check()
  await page.getByRole('button', { name: 'Card data' }).click()
  await page.getByRole('button', { name: 'Update cards' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your internet connection', {
    timeout: 15_000,
  })
  await expect(page.getByRole('alert')).toContainText('Your existing cards are unchanged.')
  await check()
})

test('filters cards and draws only the visible ones', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(
    Array.from({ length: 900 }, (_, index) => ({
      localId: String(index + 1).padStart(4, '0'),
      name: index % 2 ? 'Eevee' : 'Pikachu',
      hp: index % 2 ? 50 : 70,
      regulationMark: index % 4 < 2 ? 'G' : 'H',
    })),
  )
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('card-count')).toContainText('901 cards')
  await page.getByRole('button', { name: 'Browse cards' }).click()

  const count = page.getByTestId('result-count')
  const cards = page.getByRole('region', { name: 'Cards' })
  await expect(count).toHaveText('901 cards')
  await expect(cards.getByRole('listitem').first()).toBeVisible()
  expect(await cards.getByRole('listitem').count()).toBeLessThan(100)

  // Every other card is an Eevee, and half of those have mark H.
  await page.getByLabel('Search cards').fill('eev')
  await expect(count).toHaveText('450 cards')
  await page.getByRole('checkbox', { name: 'H', exact: true }).check()
  await expect(count).toHaveText('225 cards')

  await cards.evaluate((element) => element.scrollTo(0, element.scrollHeight))
  await expect(page.getByTestId('sv05-0900')).toBeInViewport()
  // Another screen and back keeps the place.
  await page.getByRole('button', { name: 'Card data' }).click()
  await expect(cards).toBeHidden()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await expect(page.getByTestId('sv05-0900')).toBeInViewport()

  // So does another window size, which changes the number of columns.
  const resize = (width: number) =>
    app!.evaluate(({ BrowserWindow }, width) => {
      BrowserWindow.getAllWindows()[0]!.setSize(width, 800)
    }, width)
  const columns = () =>
    cards.evaluate((element) => {
      const lefts = [...element.querySelectorAll('li')].map((item) => item.style.left)
      return new Set(lefts).size
    })
  const wide = await columns()
  await cards.evaluate((element) => element.scrollTo(0, element.scrollHeight / 2))
  const topCard = () =>
    cards.evaluate((element) => {
      const view = element.getBoundingClientRect()
      const items = [...element.querySelectorAll('li')]
      return items.find((item) => {
        const { top, bottom } = item.getBoundingClientRect()
        return bottom > view.top + 20 && top < view.bottom
      })?.dataset['testid']
    })
  // Empty until the grid has drawn the new rows.
  await expect.poll(topCard).toBeTruthy()
  const place = (await topCard())!
  await resize(900)
  await expect.poll(columns).toBeLessThan(wide)
  await expect(page.getByTestId(place)).toBeInViewport()
  await resize(1280)
  await expect.poll(columns).toBe(wide)
  await expect(page.getByTestId(place)).toBeInViewport()

  // A new search starts at the top.
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(count).toHaveText('450 cards')
  await expect(page.getByTestId('sv05-0002')).toBeInViewport()

  await page.getByRole('combobox', { name: 'Lowest HP' }).selectOption('70')
  await expect(page.getByText('No cards match')).toBeVisible()
})

test('opens cards, Pokémon and sets', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download all pictures' })).toBeDisabled()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await page.getByRole('button', { name: 'Browse cards' }).click()

  const tile = page.getByRole('button', { name: 'Pikachu, Set sv05 101' })
  const article = page.getByRole('article', { name: 'Card' })
  await tile.click()
  await expect(article.getByRole('heading', { name: 'Pikachu', exact: true })).toBeVisible()
  await expect(article).toContainText('70 HP')
  await expect(article).toContainText('Regulation mark G is not legal.')
  // The other Pikachu has different HP, so it is another card.
  await article.getByRole('button', { name: 'Pikachu, Set sv05 190' }).click()
  await expect(article).toContainText('50 HP')

  // Back goes through the cards, and then to the card in the grid.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(article).toContainText('70 HP')
  await page.keyboard.press('Escape')
  await expect(article).toBeHidden()
  await expect(tile).toBeFocused()

  await page.getByRole('button', { name: 'Pokémon', exact: true }).click()
  await page.getByLabel('Find a Pokémon').fill('PIKÁ')
  await page.getByRole('button', { name: 'Pikachu 2 cards' }).click()
  await expect(page.getByTestId('result-count')).toHaveText('2 cards')
  await page.getByRole('button', { name: 'Stop showing only Pikachu' }).click()
  await expect(page.getByTestId('result-count')).toHaveText('3 cards')

  await page.getByRole('button', { name: 'Sets', exact: true }).click()
  await page.getByRole('button', { name: /Set me01/ }).click()
  await expect(page.getByTestId('result-count')).toHaveText('1 card')
  await expect(page.getByTestId('me01-001')).toBeVisible()
})

test('builds, copies, renames and deletes decks', async () => {
  let page = await launch()
  await expect(page.getByRole('button', { name: 'Decks', exact: true })).toBeDisabled()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()

  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  const tile = page.getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true }).first()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await expect(tile).toBeVisible()
  await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(0)

  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Create deck' })).toBeDisabled()
  await page.getByLabel('New deck name').fill('  Zappy  ')
  await page.keyboard.press('Enter')
  await expect(panel.getByRole('heading', { name: 'Zappy' })).toBeVisible()
  await expect(page.getByTestId('deck-count')).toHaveText('0 of 60 cards')
  await chooseLayout(page, 'Cards')

  // By click, quickly, and by dragging.
  await page
    .getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' })
    .click({ clickCount: 3 })
  await expect(page.getByTestId('deck-count')).toHaveText('3 of 60 cards')
  await tile.dragTo(panel)
  await expect(page.getByTestId('deck-count')).toHaveText('4 of 60 cards')
  await page.getByRole('button', { name: 'Mega, Set me01 001', exact: true }).dragTo(panel)
  await expect(panel.getByRole('region', { name: 'Other Trainer' })).toBeVisible()
  await expect(page.getByTestId('sv05-190').getByTitle('Copies in the deck')).toHaveText('4')

  const inDeck = page.getByTestId('deck-sv05-190')
  await inDeck.getByRole('button', { name: /^Remove one/ }).click()
  await expect(inDeck.getByTestId('copies')).toHaveText('3')
  await panel.getByRole('button', { name: 'Images' }).click()
  await expect(inDeck.locator('img')).toBeVisible()

  // The card page can add too, and shows why a card is not legal in the panel.
  await inDeck.getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true }).click()
  const article = page.getByRole('article', { name: 'Card' })
  await article.getByRole('button', { name: 'Pikachu, Set sv05 101', exact: true }).click()
  await expect(article).toContainText('70 HP')
  await article.getByText('Add to deck').click()
  await expect(page.getByTestId('deck-sv05-101')).toContainText('Not legal')
  await expect(page.getByTestId('deck-count')).toHaveText('5 of 60 cards')
  await app?.close()

  page = await launch()
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  const deck = (name: string) => page.getByRole('listitem', { name, exact: true })
  await expect(deck('Zappy')).toContainText('5 of 60 cards')
  await deck('Zappy').getByRole('button', { name: 'Copy' }).click()
  await deck('Zappy (copy)').getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Deck name', { exact: true }).fill('Second')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(deck('Second')).toContainText('5 of 60 cards')

  // Deleting asks first, and closes the deck when it is open.
  await deck('Second').getByRole('button', { name: 'Open' }).click()
  const reopened = page.getByRole('region', { name: 'Deck', exact: true })
  await expect(reopened.getByRole('heading', { name: 'Second' })).toBeVisible()
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await deck('Second').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Keep' }).click()
  await deck('Second').getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(deck('Second')).toHaveCount(0)
  await expect(deck('Zappy')).toBeVisible()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await expect(page.getByTestId('result-count')).toBeVisible()
  await expect(reopened).toHaveCount(0)
})

type Layout = 'Cards' | 'Deck' | 'Deck only'

/** Only possible while a deck is open. */
async function chooseLayout(page: Page, layout: Layout) {
  const button = page
    .getByRole('group', { name: 'Layout' })
    .getByRole('button', { name: layout, exact: true })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

/** Downloads the cards, then creates a deck and opens it, normally beside the card browser. */
async function openNewDeck(
  cards: NonNullable<Parameters<typeof fakeInternet>[0]>,
  withCodes = false,
  layout: Layout = 'Cards',
) {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(cards, withCodes)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByLabel('New deck name').fill('Zappy')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('deck-count')).toHaveText('0 of 60 cards')
  await chooseLayout(page, layout)
  return page
}

test('removing the last copy never reaches the next card', async () => {
  const page = await openNewDeck(PIKACHU)
  const add = (number: string) =>
    page.getByRole('button', { name: `Add Pikachu, Set sv05 ${number} to the deck` })
  await add('101').click()
  await add('190').click({ clickCount: 3 })
  await expect(page.getByTestId('deck-count')).toHaveText('4 of 60 cards')

  const first = page.getByTestId('deck-sv05-101')
  const next = page.getByTestId('deck-sv05-190')
  const minus = first.getByRole('button', { name: /^Remove one/ })
  const { x, y } = (await minus.boundingBox())!
  await page.mouse.click(x + 5, y + 5)
  await expect(page.getByTestId('deck-count')).toHaveText('3 of 60 cards')
  await page.mouse.click(x + 5, y + 5)
  await expect(first.getByTestId('copies')).toHaveText('0')
  await expect(first).toContainText('Removed')
  await expect(next).not.toContainText('Removed')
  await expect(next.getByTestId('copies')).toHaveText('3')

  // It can be put back, and disappears once the pointer leaves.
  await first.getByRole('button', { name: /^Add one/ }).click()
  await expect(first.getByTestId('copies')).toHaveText('1')
  await minus.click()
  await expect(first.getByTestId('copies')).toHaveText('0')
  await page.getByLabel('Search cards').hover()
  await expect(first).toHaveCount(0)

  // The keyboard focus keeps it too.
  await next.getByRole('button', { name: /^Remove one/ }).focus()
  for (const left of ['2', '1', '0']) {
    await page.keyboard.press('Enter')
    await expect(next.getByTestId('copies')).toHaveText(left)
  }
  await expect(next.getByRole('button', { name: /^Remove one/ })).toBeFocused()
  await page.getByLabel('Search cards').focus()
  await expect(next).toHaveCount(0)
})

/** Makes these actions fail inside the app. */
async function breakActions(...channels: string[]) {
  await app!.evaluate(({ ipcMain }, channels) => {
    for (const channel of channels) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => {
        throw new Error('disk full')
      })
    }
  }, channels)
}

test('keeps a typed deck name that could not be saved', async () => {
  const page = await openNewDeck(PIKACHU)
  await breakActions('decks:create', 'decks:rename')
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByLabel('New deck name').fill('Second')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('disk full')
  await expect(page.getByLabel('New deck name')).toHaveValue('Second')

  await page.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Deck name', { exact: true }).fill('Third')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('button', { name: 'Save name' })).toBeEnabled()
  await expect(page.getByLabel('Deck name', { exact: true })).toHaveValue('Third')
})

test('shows when a deck cannot be opened, and can try again', async () => {
  const page = await openNewDeck(PIKACHU)
  await breakActions('decks:get')
  // Forgets the deck that was already loaded.
  await page.reload()
  const open = async () => {
    await page.getByRole('button', { name: 'Decks', exact: true }).click()
    await page.getByRole('button', { name: 'Open', exact: true }).click()
  }
  await open()
  await expect(page.getByRole('alert')).toContainText('The deck could not be opened.')
  await app!.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('decks:get')
    ipcMain.handle('decks:get', (_event, id: number) => ({
      id,
      name: 'Zappy',
      cards: [],
      problems: [],
      rotation: [],
      canUndo: false,
    }))
  })
  await open()
  await expect(page.getByTestId('deck-count')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('updates the open deck when the card data changes', async () => {
  // Enough cards that losing one does not stop the update.
  const cards = Array.from({ length: 40 }, (_, index) => ({
    localId: String(index + 101),
    name: 'Pikachu',
    hp: 10 * (index + 1),
    regulationMark: 'H',
  }))
  const page = await openNewDeck(cards)
  const add = (number: string) =>
    page.getByRole('button', { name: `Add Pikachu, Set sv05 ${number} to the deck` })
  await add('101').click({ clickCount: 2 })
  await add('102').click()
  await expect(page.getByTestId('deck-count')).toHaveText('3 of 60 cards')
  await expect(page.getByTestId('deck-sv05-102')).not.toContainText('Not legal')

  // The first card leaves the card data and the second loses its legal mark.
  await fakeInternet(
    cards
      .slice(1)
      .map((card) => (card.localId === '102' ? { ...card, regulationMark: 'G' } : card)),
  )
  await page.getByRole('button', { name: 'Card data' }).click()
  await page.getByRole('button', { name: 'Update cards' }).click()
  await expect(page.getByTestId('last-update')).toContainText('0 new, 1 changed and 1 removed')
  const affected = page.getByTestId('affected-decks')
  await expect(affected).toContainText('Zappy')
  await expect(affected).toContainText('Pikachu Set sv05 101 is no longer in the card data')
  await expect(affected).toContainText('Pikachu Set sv05 102 is no longer legal')
  await page.getByRole('button', { name: 'Browse cards' }).click()

  await expect(page.getByTestId('deck-sv05-102')).toContainText('Not legal')
  const gone = page
    .getByRole('region', { name: 'Not in the card data' })
    .getByTestId('deck-sv05-101')
  await expect(gone).toContainText('Pikachu')
  await expect(gone.getByRole('button', { name: /^Add one/ })).toBeDisabled()
  await gone.getByRole('button', { name: /^Remove one/ }).click()
  await expect(gone.getByTestId('copies')).toHaveText('1')
  await expect(page.getByTestId('deck-count')).toHaveText('2 of 60 cards')
})

test('checks the deck while it changes, and undoes changes', async () => {
  const page = await openNewDeck(PIKACHU)
  const check = page.getByRole('region', { name: 'Deck check' })
  const count = page.getByTestId('deck-count')
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  await expect(check).toContainText('Add a Basic Pokémon.')
  await expect(undo).toHaveAttribute('aria-disabled', 'true')

  const add = (number: string) =>
    page.getByRole('button', { name: `Add Pikachu, Set sv05 ${number} to the deck` })
  await add('190').click({ clickCount: 4 })
  await expect(check).toContainText('Add 56 cards.')
  await expect(check).not.toContainText('Basic Pokémon')
  // The same name counts across cards, legal or not.
  const place = await page.getByTestId('deck-sv05-190').boundingBox()
  await add('101').click()
  await expect(check).toContainText('5 cards named Pikachu (limit 4).')
  await expect(check).toContainText('Regulation mark G is not legal: Pikachu')
  await expect(page.getByTestId('deck-sv05-190')).toContainText('Too many')

  await undo.click()
  await expect(count).toHaveText('4 of 60 cards')
  await expect(page.getByTestId('deck-sv05-190')).not.toContainText('Too many')
  // The list of problems never moves the cards.
  expect(await page.getByTestId('deck-sv05-190').boundingBox()).toEqual(place)

  // Nor do the labels move the buttons between the pictures.
  await page.getByRole('button', { name: 'Images' }).click()
  const minus = page.getByRole('button', { name: 'Remove one Pikachu, Set sv05 190' })
  const beforeLabel = await minus.boundingBox()
  await add('190').click()
  await expect(page.getByTestId('deck-sv05-190')).toContainText('Too many')
  expect(await minus.boundingBox()).toEqual(beforeLabel)
  await undo.click()
  await expect(count).toHaveText('4 of 60 cards')
  // Holding the keys takes back one change.
  await page.keyboard.down('Control')
  for (let press = 0; press < 3; press++) await page.keyboard.down('z')
  await page.keyboard.up('z')
  await page.keyboard.up('Control')
  await expect(count).toHaveText('3 of 60 cards')

  // A text field keeps its own undo.
  await page.getByLabel('Search cards').fill('pika')
  await page.keyboard.press('Control+z')
  await expect(page.getByLabel('Search cards')).toHaveValue('')
  await expect(count).toHaveText('3 of 60 cards')
})

test('says when a deck is ready', async () => {
  const names = Array.from({ length: 15 }, (_, index) => `Mon${String.fromCharCode(65 + index)}`)
  const page = await openNewDeck(
    names.map((name, index) => ({
      localId: String(index + 101),
      name,
      hp: 50,
      regulationMark: 'H',
    })),
  )
  const check = page.getByRole('region', { name: 'Deck check' })
  await page.evaluate(async () => {
    const [deck] = await window.api.listDecks()
    for (let number = 101; number <= 115; number++) {
      await window.api.changeDeckCard(deck!.id, `sv05-${number}`, number === 115 ? 3 : 4)
    }
  })
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(check).toContainText('Add 1 card.')

  // Far down the list, the cards keep their place when the last problem disappears.
  const last = page.getByTestId('deck-sv05-115')
  await last.scrollIntoViewIfNeeded()
  const place = await last.boundingBox()
  await last.getByRole('button', { name: /^Add one/ }).click()
  await expect(check).toHaveText('Ready to play in Standard')
  expect(await last.boundingBox()).toEqual(place)
})

test('shows the odds and charts of the open deck', async () => {
  // Two printings of Pikachu and one Basic Pokémon each of 13 other names.
  const cards = Array.from({ length: 15 }, (_, index) => ({
    localId: String(index + 101),
    name: index < 2 ? 'Pikachu' : `Mon${String.fromCharCode(65 + index)}`,
    hp: 50,
    regulationMark: 'H',
  }))
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(cards)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  const tab = (name: string) => page.getByRole('navigation').getByRole('button', { name })
  await tab('Odds').click()
  await expect(page.getByText('Open a deck to see its odds and charts.')).toBeVisible()

  // 10 Basic Pokémon, of which 4 are Pikachu from two printings, and 49 other cards.
  await page.evaluate(async () => {
    const id = await window.api.createDeck('Zappy')
    await window.api.changeDeckCard(id, 'sv05-101', 3)
    await window.api.changeDeckCard(id, 'sv05-102', 1)
    await window.api.changeDeckCard(id, 'sv05-103', 6)
    await window.api.changeDeckCard(id, 'me01-001', 49)
  })
  await page.getByRole('button', { name: 'Choose a deck' }).click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await tab('Odds').click()

  // No numbers for a deck of 59 cards, but the charts are there.
  const odds = page.getByRole('region', { name: 'Odds' })
  const mix = page.getByRole('region', { name: 'Card mix' })
  await expect(odds).toContainText('The deck has 59 of 60 cards.')
  await expect(odds).not.toContainText('%')
  await expect(mix.getByRole('row', { name: /^Pokémon/ })).toContainText('10 (17%)')
  await expect(page.getByRole('region', { name: 'Evolution lines' })).toContainText(
    'No evolved Pokémon in this deck.',
  )

  await tab('Browse cards').click()
  await page
    .getByTestId('deck-me01-001')
    .getByRole('button', { name: /^Add one/ })
    .click()
  await tab('Odds').click()
  await expect(page.getByTestId('mulligan')).toHaveText('25.9%')
  await expect(odds).toContainText('These odds cover plain draws only')

  // The copies of both printings count together.
  await page.getByLabel('Card', { exact: true }).selectOption({ label: 'Pikachu (4)' })
  await expect(page.getByTestId('any-hand')).toHaveText('39.9%')
  const byTurn = page.getByRole('table', { name: 'At least one copy drawn by your turn' })
  await expect(byTurn.getByRole('row')).toHaveCount(12)
  // 39.95% of hands have a Pikachu, and 74.14% have a Basic Pokémon and are kept.
  await expect(byTurn.getByRole('row', { name: /^Opening hand/ })).toContainText('53.9%')
  const prizes = page.getByRole('table', { name: 'Copies in your Prizes' })
  await expect(prizes.getByRole('row', { name: /^Exactly/ })).toHaveCount(4)

  // Another card keeps the mulligan chance but has its own odds. A hand of 7 Pokémon is possible, so
  // even 50 copies are not certain.
  await page.getByLabel('Card', { exact: true }).selectOption({ label: 'Mega (50)' })
  await expect(byTurn.getByRole('row', { name: /^Opening hand/ })).toContainText('> 99.9%')
  await expect(page.getByTestId('mulligan')).toHaveText('25.9%')
})

test('charts Energy and evolution lines, and counts Pokémon that can start', async () => {
  const mark = { regulationMark: 'H' }
  const page = await openNewDeck([
    { ...mark, localId: '101', name: 'Scorbunny', hp: 70 },
    {
      ...mark,
      localId: '102',
      name: 'Raboot',
      hp: 90,
      stage: 'Stage1',
      evolveFrom: 'Scorbunny',
    },
    {
      ...mark,
      localId: '103',
      name: 'Cinderace',
      hp: 160,
      stage: 'Stage2',
      evolveFrom: 'Raboot',
      attacks: [{ name: 'Kick', cost: ['Fire', 'Colorless'] }],
      abilities: [
        {
          type: 'Ability',
          name: 'Explosiveness',
          effect:
            'If this Pokémon is in your hand when you are setting up to play, you may put it face down in the Active Spot.',
        },
      ],
    },
    { ...mark, localId: '104', name: 'Fire Energy', category: 'Energy', stage: undefined },
  ])
  await page.evaluate(async () => {
    const id = await window.api.createDeck('Starters')
    await window.api.changeDeckCard(id, 'sv05-101', 4)
    await window.api.changeDeckCard(id, 'sv05-103', 4)
    await window.api.changeDeckCard(id, 'sv05-104', 52)
  })
  const tab = (name: string) => page.getByRole('navigation').getByRole('button', { name })
  await tab('Decks').click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Starters' })
    .getByRole('button', { name: 'Open', exact: true })
    .click()
  await tab('Odds').click()

  await expect(page.getByTestId('mulligan')).toHaveText('34.6%')
  const odds = page.getByRole('region', { name: 'Odds' })
  await expect(odds).toContainText(
    'none of the 4 Basic Pokémon in the deck, nor any of the 4 other cards that can start in the Active Spot. Fossil',
  )
  await expect(page.getByTestId('other-starters')).toBeVisible()

  const cells = (region: string, row: RegExp) =>
    page.getByRole('region', { name: region }).getByRole('row', { name: row }).getByRole('cell')
  const energy = page.getByRole('region', { name: 'Energy' })
  await expect(energy.getByRole('columnheader')).toHaveText([
    'Type',
    'Basic Energy',
    'Pokémon that need it',
  ])
  await expect(cells('Energy', /^Fire/)).toHaveText(['52', '4'])
  await expect(cells('Evolution lines', /Scorbunny/)).toHaveText('4')
  await expect(cells('Evolution lines', /Raboot/)).toHaveText('Not in the deck')
  await expect(cells('Evolution lines', /Cinderace/)).toHaveText('4')
})

test('draws practice hands with the open deck', async () => {
  const setup =
    'If this Pokémon is in your hand when you are setting up to play, you may put it face down in the Active Spot.'
  const page = await openNewDeck([
    {
      localId: '101',
      name: 'Cinderace',
      hp: 160,
      regulationMark: 'H',
      stage: 'Stage2',
      evolveFrom: 'Raboot',
      abilities: [{ type: 'Ability', name: 'Explosiveness', effect: setup }],
    },
    { localId: '102', name: 'Snorlax', hp: 150, regulationMark: 'H' },
  ])
  await page.evaluate(async () => {
    const id = await window.api.createDeck('Practice deck')
    await window.api.changeDeckCard(id, 'me01-001', 49)
    await window.api.changeDeckCard(id, 'sv05-101', 4)
    await window.api.changeDeckCard(id, 'sv05-102', 6)
  })
  const tab = (name: string) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const openDeck = async (name: string) => {
    await tab('Decks').click()
    const row = page.getByRole('listitem').filter({ hasText: name })
    await row.getByRole('button', { name: 'Open', exact: true }).click()
  }
  /**
   * Makes each next shuffle put the card at the next of these places in the deck on top, and the
   * others after it in order. The deck has 50 Mega, then 4 Cinderace, then 6 Snorlax.
   */
  const stack = (...tops: number[]) =>
    page.evaluate((tops) => {
      const numbers: number[] = []
      for (const top of tops) {
        const cards = Array.from({ length: 60 }, (_, index) => index)
        for (let last = 59; last > 0; last--) {
          const other = cards.indexOf((top + last) % 60)
          ;[cards[last], cards[other]] = [cards[other]!, cards[last]!]
          numbers.push((other + 0.5) / (last + 1))
        }
      }
      let next = 0
      Math.random = () => numbers[next++ % numbers.length]!
    }, tops)
  const hand = page.getByRole('region', { name: 'Opening hand' }).getByRole('listitem')
  const prizes = page.getByRole('region', { name: 'Prizes', exact: true })
  const drawn = page.getByRole('region', { name: 'Drawn cards' }).getByRole('listitem')
  const expectFacts = async (turn: string, left: number, mulligans: number) => {
    await expect(page.getByTestId('turn')).toHaveText(turn)
    await expect(page.getByTestId('cards-left')).toHaveText(String(left))
    await expect(page.getByTestId('mulligans')).toHaveText(String(mulligans))
  }

  // Refused for the same reasons as the odds.
  await openDeck('Practice deck')
  await tab('Practice').click()
  await expect(page.getByText('The deck has 59 of 60 cards.').last()).toBeVisible()
  await expect(button('New hand')).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByText('You cannot play cards or use search effects here')).toBeVisible()
  await tab('Browse cards').click()
  const mega = page.getByTestId('deck-me01-001')
  await mega.getByRole('button', { name: /^Add one/ }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('60 of 60 cards')
  await tab('Practice').click()

  // Only Mega, so there is nothing to keep.
  await stack(43)
  await button('New hand').click()
  await expect(page.getByText('Mulligan: none of these 7 cards can start')).toBeVisible()
  await expect(hand).toHaveCount(7)
  await expectFacts('Setup', 53, 1)
  await expect(prizes).toHaveCount(0)
  await expect(button('Keep hand')).toHaveAttribute('aria-disabled', 'true')
  await expect(button('Draw for turn 1')).toHaveAttribute('aria-disabled', 'true')

  // One Cinderace, so the player chooses. A double click must not take the mulligan.
  await expect(button('Take a mulligan')).toHaveAttribute('aria-disabled', 'true')
  await stack(44, 43)
  await button('Draw again').dblclick()
  await expect(page.getByText('no Basic Pokémon, but Cinderace can start')).toBeVisible()
  await expect(button('Draw again')).toHaveAttribute('aria-disabled', 'true')
  await expectFacts('Setup', 53, 1)
  await stack(43)
  await button('Take a mulligan').click()
  await expectFacts('Setup', 53, 3)
  await stack(44)
  await button('Draw again').click()
  await button('Keep hand').click()
  await expectFacts('Before turn 1', 47, 3)

  await expect(prizes.getByRole('img', { name: /face down$/ })).toHaveCount(6)
  await expect(prizes).not.toContainText('Cinderace')
  await button('Look at Prizes').click()
  await expect(prizes.getByRole('listitem').filter({ hasText: 'Cinderace' })).toHaveCount(3)
  await expect(prizes.getByRole('listitem').filter({ hasText: 'Snorlax' })).toHaveCount(3)

  await button('Draw for turn 1').click()
  await expect(drawn).toHaveText(['SnorlaxTurn 1'])
  await expectFacts('1', 46, 3)

  // The game goes on with its own cards when the deck changes.
  const changed = page.getByTestId('deck-changed')
  await expect(changed).toHaveCount(0)
  await tab('Browse cards').click()
  await mega.getByRole('button', { name: /^Remove one/ }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('59 of 60 cards')
  await tab('Practice').click()
  await expect(changed).toBeVisible()
  await expect(button('New hand')).toHaveAttribute('aria-disabled', 'true')
  await button('Draw for turn 2').click()
  await expect(drawn).toHaveText(['SnorlaxTurn 2', 'SnorlaxTurn 1'])
  await expectFacts('2', 45, 3)
  await tab('Browse cards').click()
  await button('Undo').click()
  // Practice draws changed nothing in the deck.
  await expect(page.getByTestId('deck-count')).toHaveText('60 of 60 cards')
  await tab('Practice').click()
  await expect(changed).toHaveCount(0)

  // Six Snorlax, so the hand is kept at once and the Prizes are face down again.
  await stack(54)
  await button('New hand').click()
  await expectFacts('Before turn 1', 47, 0)
  await expect(hand.getByRole('img', { name: 'Snorlax, Set sv05 102' })).toHaveCount(6)
  await expect(prizes.getByRole('img', { name: /face down$/ })).toHaveCount(6)
  await expect(drawn).toHaveCount(0)

  // The keyboard can draw the whole deck, and stays on the button.
  await button('Draw for turn 1').focus()
  for (let turn = 1; turn <= 47; turn++) await page.keyboard.press('Enter')
  await expectFacts('47', 0, 0)
  await expect(page.getByText('The deck is empty.')).toBeVisible()
  await expect(button('Draw for turn 48')).toBeFocused()
  await page.keyboard.press('Enter')
  await expectFacts('47', 0, 0)

  // Another deck ends the game.
  await openDeck('Zappy')
  await tab('Practice').click()
  await expect(page.getByText('The deck has 0 of 60 cards.').last()).toBeVisible()
  await expect(hand).toHaveCount(0)
})

test('calculates damage, and asks for what depends on card text', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet([
    {
      localId: '001',
      name: 'Charmander',
      hp: 70,
      regulationMark: 'H',
      types: ['Fire'],
      attacks: [
        { name: 'Ember', cost: ['Fire'], damage: 60 },
        {
          name: 'Flare',
          cost: ['Fire'],
          damage: '30×',
          effect: "Flip 3 coins. This attack's damage isn't affected by Weakness.",
        },
        { name: 'Curse', cost: [], effect: 'Put 5 damage counters on it.' },
      ],
    },
    {
      localId: '002',
      name: 'Tangela',
      hp: 210,
      regulationMark: 'H',
      types: ['Grass'],
      weaknesses: [{ type: 'Fire', value: '×2' }],
      resistances: [{ type: 'Fire', value: '-30' }],
    },
  ])
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByLabel('New deck name').fill('Fire')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Add Charmander, Set sv05 001 to the deck' }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')

  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  const attacker = page.getByRole('region', { name: 'Attacker' })
  const target = page.getByRole('region', { name: 'Target' })
  const result = page.getByRole('region', { name: 'Result' })
  const damage = page.getByTestId('damage')
  const hits = page.getByTestId('hits')
  await expect(page.getByText('Not calculated:')).toBeVisible()
  await expect(result).toContainText('Choose an attacker.')
  // The open deck is offered without typing.
  await attacker.getByRole('button', { name: /^Charmander/ }).click()
  await expect(attacker.getByRole('button', { name: 'Change attacker' })).toBeFocused()
  await target.getByLabel('Find the target').fill('tang')
  await target.getByRole('button', { name: /^Tangela/ }).click()

  // 60 × 2 − 30.
  await expect(attacker.getByLabel('Base damage')).toHaveValue('60')
  await expect(damage).toHaveText('90')
  await expect(hits).toHaveText('3')
  await expect(page.getByTestId('hits-detail')).toContainText('120 HP after 1 hit')
  await attacker.getByLabel('Effects on the attacker, + or −').fill('30')
  await expect(damage).toHaveText('150')
  await target.getByLabel('Effects on the target, + or −').fill('-20')
  await expect(damage).toHaveText('130')
  await target.getByLabel('Damage already on it').fill('80')
  await expect(hits).toHaveText('1')
  await target.getByLabel('Damage already on it').fill('85')
  await expect(result).toContainText('Correct “Damage already on it”.')
  await expect(damage).toBeHidden()
  await target.getByLabel('Damage already on it').fill('')
  await target.getByLabel('On the Bench').check()
  await expect(damage).toHaveText('70')
  await target.getByLabel('On the Bench').uncheck()

  // Damage that depends on the text is never filled in.
  await attacker.getByRole('radio', { name: /Flare/ }).check()
  await expect(attacker.getByLabel('Base damage')).toHaveValue('')
  await expect(page.getByTestId('enter-damage')).toContainText('The card prints 30×')
  await expect(result).toContainText('Enter the base damage.')
  await expect(damage).toBeHidden()
  await attacker.getByLabel('Base damage').fill('60')
  // (60 + 30) × 2 − 30 − 20, until the box is ticked.
  await expect(damage).toHaveText('130')
  await expect(page.getByTestId('ignores-reminder')).toBeVisible()
  await expect(attacker.getByLabel('Ignores Weakness')).not.toBeChecked()
  await attacker.getByLabel('Ignores Weakness').check()
  await expect(damage).toHaveText('40')

  // The helper starts with the printed amount, and fills in the base damage.
  await attacker.getByLabel('How many').fill('3')
  await expect(page.getByTestId('worked-out')).toHaveText('30 × 3 = 90')
  await expect(attacker.getByLabel('Base damage')).toHaveValue('90')
  // 90 + 30 − 30 − 20.
  await expect(damage).toHaveText('70')
  await attacker.getByLabel('How many').fill('')
  await expect(attacker.getByLabel('Base damage')).toHaveValue('')
  await expect(damage).toBeHidden()
  await attacker.getByLabel('How many').fill('2')
  // A typed total replaces the sum.
  await attacker.getByLabel('Base damage').fill('30')
  await expect(attacker.getByLabel('How many')).toHaveValue('')
  await expect(page.getByTestId('energy-reminder')).toBeHidden()

  // Damage counters skip every step.
  await attacker.getByRole('radio', { name: /Curse/ }).check()
  await expect(page.getByTestId('enter-damage')).toContainText('prints no damage')
  await attacker.getByLabel('Places damage counters instead of doing damage').check()
  await attacker.getByLabel('Damage counters placed').fill('5')
  await expect(damage).toHaveText('50')
  await expect(hits).toHaveText('5')
  await expect(result.getByRole('table')).toBeHidden()

  // Another target starts without the old changes. The old one can also be kept.
  await target.getByRole('button', { name: 'Change target' }).click()
  await expect(target.getByLabel('Find the target')).toBeFocused()
  await target.getByRole('button', { name: 'Keep Tangela' }).click()
  await expect(hits).toHaveText('5')
  await target.getByRole('button', { name: 'Change target' }).click()
  await target.getByLabel('Find the target').fill('char')
  await target.getByRole('button', { name: /^Charmander/ }).click()
  await expect(hits).toHaveText('2')
  await attacker.getByRole('radio', { name: /Ember/ }).check()
  await expect(target.getByLabel('Effects on the target, + or −')).toHaveValue('')
})

test('helps with changed Weakness, Energy coins and Tera, and can load a Pokémon again', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet([
    {
      localId: '001',
      name: 'Clefairy',
      hp: 70,
      regulationMark: 'H',
      types: ['Psychic'],
      attacks: [
        { name: 'Slap', cost: [], damage: 60 },
        {
          name: 'Count',
          cost: [],
          damage: '30×',
          effect: 'This attack does 30 damage for each Energy attached to this Pokémon.',
        },
        {
          name: 'Coins',
          cost: [],
          damage: '80×',
          effect:
            'Flip a coin for each Energy attached to this Pokémon. This attack does 80 damage for each heads.',
        },
      ],
    },
    {
      localId: '002',
      name: 'Dragapult',
      hp: 320,
      regulationMark: 'H',
      types: ['Dragon'],
      tera: true,
    },
  ])
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  const attacker = page.getByRole('region', { name: 'Attacker' })
  const target = page.getByRole('region', { name: 'Target' })
  const damage = page.getByTestId('damage')
  const chooseAttacker = async () => {
    await attacker.getByLabel('Find the attacker').fill('clef')
    await attacker.getByRole('button', { name: /^Clefairy/ }).click()
  }

  // The first load fails. The same Pokémon can be chosen again.
  await app!.evaluate(({ ipcMain }) => {
    type Handler = Parameters<typeof ipcMain.handle>[1]
    const channel = 'cards:get'
    // Electron has no public way to read a handler.
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })
      ._invokeHandlers
    const original = handlers.get(channel)!
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, () => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, original)
      throw new Error('disk full')
    })
  })
  await chooseAttacker()
  await expect(attacker.getByRole('alert')).toContainText('disk full')
  await chooseAttacker()
  await expect(attacker.getByRole('button', { name: 'Change attacker' })).toBeFocused()
  await expect(attacker.getByRole('alert')).toHaveCount(0)

  // A Weakness that a card changed, until there is another attacker.
  await target.getByLabel('Find the target').fill('drag')
  await target.getByRole('button', { name: /^Dragapult/ }).click()
  await expect(damage).toHaveText('60')
  const weakness = target.getByLabel('Weakness to this attacker')
  await weakness.selectOption('×2')
  await expect(damage).toHaveText('120')
  await attacker.getByRole('button', { name: 'Change attacker' }).click()
  await chooseAttacker()
  await expect(weakness).toHaveValue('')
  await expect(damage).toHaveText('60')

  await expect(page.getByTestId('tera-reminder')).toBeHidden()
  await target.getByLabel('On the Bench').check()
  await expect(page.getByTestId('tera-reminder')).toBeVisible()

  const energy = page.getByTestId('energy-reminder')
  await attacker.getByRole('radio', { name: /Count/ }).check()
  await expect(energy).toContainText('Count the Energy that is provided')
  await attacker.getByRole('radio', { name: /Coins/ }).check()
  await expect(energy).toContainText('enter the number of heads')
})

test('plans matchups, records games and offers opposing Pokémon', async () => {
  let page = await openNewDeck(
    [
      ...PIKACHU,
      {
        localId: '010',
        name: 'Dreepy',
        hp: 70,
        regulationMark: 'H',
        types: ['Dragon'],
        attacks: [{ name: 'Bite', cost: [], damage: 40 }],
      },
    ],
    true,
  )
  await page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')
  const tab = (name: string) => page.getByRole('button', { name, exact: true })
  const item = (name: string) => page.getByRole('listitem', { name, exact: true })

  // Without an opposing deck, the damage screen has nothing more to offer.
  await tab('Damage').click()
  await expect(page.getByRole('region', { name: 'Attacker' })).toBeVisible()
  await expect(page.getByLabel('Opposing deck', { exact: true })).toHaveCount(0)

  // A name is enough.
  await tab('Matchups').click()
  await page.getByLabel('New opposing deck').fill('Dragapult')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Zappy against Dragapult' })).toBeVisible()
  await page.getByLabel('Plan', { exact: true }).fill('Attack first')
  await page.getByLabel('Notes', { exact: true }).fill('Weak to nothing')

  // One click records a game. A double click does not record two.
  const record = page.getByTestId('record')
  const games = page.getByRole('list', { name: 'Games' }).getByRole('listitem')
  await expect(record).toHaveText('No games yet')
  await tab('Win').dblclick()
  await expect(record).toHaveText('1-0-0 · won 100% of 1 game')
  await page.getByLabel('Date').fill('2026-01-02')
  await page.getByLabel('You went').selectOption('Second')
  await page.getByLabel('Note', { exact: true }).fill('No Energy')
  // Enter in the note must not record anything.
  await page.getByLabel('Note', { exact: true }).press('Enter')
  await tab('Loss').click()
  await expect(record).toHaveText('1-1-0 · won 50.0% of 2 games')
  await expect(page.getByTestId('record-second')).toContainText('0-1-0')
  await expect(games).toHaveCount(2)
  await expect(games.last()).toContainText('Jan 2, 2026 · went second')
  await expect(games.last()).toContainText('No Energy')
  await page.getByLabel('Date').fill('2090-01-01')
  await expect(tab('Tie')).toBeDisabled()
  await expect(page.getByText('This date is in the future.')).toBeVisible()

  await games.last().getByRole('button', { name: 'Change' }).click()
  await games.last().getByLabel('Result').selectOption('Tie')
  await games.last().getByRole('button', { name: 'Save game' }).click()
  await expect(record).toHaveText('1-0-1 · won 50.0% of 2 games')
  await games.first().getByRole('button', { name: 'Delete' }).click()
  await games.first().getByRole('button', { name: 'Yes, delete' }).click()
  await expect(record).toHaveText('0-0-1 · won 0% of 1 game')

  // The list is optional and can come later.
  await tab('Paste a list').click()
  const importer = page.getByRole('region', { name: 'Card list of the opposing deck' })
  await importer.getByRole('textbox').fill('4 Dreepy TEF 10')
  await importer.getByRole('button', { name: 'Preview' }).click()
  await importer.getByRole('button', { name: 'Save card list' }).click()
  await page.getByText('4 of 60 cards').click()
  await expect(page.getByText('4 × Dreepy, Set sv05 010')).toBeVisible()

  // Both decks are offered on both sides, once the opposing deck is chosen.
  await tab('Damage').click()
  const attacker = page.getByRole('region', { name: 'Attacker' })
  const target = page.getByRole('region', { name: 'Target' })
  await expect(attacker.getByRole('button', { name: /^Dreepy/ })).toHaveCount(0)
  await page.getByLabel('Opposing deck', { exact: true }).selectOption('Dragapult')
  await expect(target.getByRole('list', { name: 'In Dragapult' })).toContainText('Dreepy')
  await attacker
    .getByRole('list', { name: 'In Dragapult' })
    .getByRole('button', { name: /^Dreepy/ })
    .click()
  await target
    .getByRole('list', { name: 'In your deck' })
    .getByRole('button', { name: /^Pikachu/ })
    .click()
  await expect(page.getByTestId('damage')).toHaveText('40')
  await app?.close()

  // Everything is still there after a restart. A copy takes the plan, not the games.
  page = await launch()
  await tab('Matchups').click()
  await tab('Choose a deck').click()
  await item('Zappy').getByRole('button', { name: 'Copy' }).click()
  await item('Zappy (copy)').getByRole('button', { name: 'Open' }).click()
  await tab('Matchups').click()
  await expect(item('Dragapult')).toContainText('No games yet')
  await expect(item('Dragapult')).toContainText('Has a plan or notes · 4 cards')
  await tab('Decks').click()
  await item('Zappy').getByRole('button', { name: 'Open' }).click()
  await tab('Matchups').click()
  await expect(page.getByTestId('total-record')).toContainText('0-0-1')
  await item('Dragapult').getByRole('button', { name: 'Open' }).click()
  await expect(page.getByLabel('Plan', { exact: true })).toHaveValue('Attack first')
  await expect(page.getByLabel('Notes', { exact: true })).toHaveValue('Weak to nothing')

  // Deleting says what goes with it.
  await tab('Decks').click()
  await item('Zappy').getByRole('button', { name: 'Delete' }).click()
  await expect(item('Zappy')).toContainText(
    'Delete this deck for good, with 1 recorded game and its plans and notes for 1 matchup?',
  )
  await expect(item('Zappy').getByRole('button', { name: 'Keep' })).toBeFocused()
  await item('Zappy').getByRole('button', { name: 'Keep' }).click()
  await tab('Matchups').click()
  await tab('← All matchups').click()
  await item('Dragapult').getByRole('button', { name: 'Delete' }).click()
  await expect(item('Dragapult')).toContainText(
    'Delete it for all your decks, with 1 recorded game and the plans and notes of 2 decks?',
  )
  await expect(item('Dragapult').getByRole('button', { name: 'Keep' })).toBeFocused()
  await item('Dragapult').getByRole('button', { name: 'Yes, delete' }).click()
  await expect(page.getByText('There are no opposing decks yet.')).toBeVisible()
})

/** Opens the matchup of the new deck Zappy against Dragapult. */
async function openNewMatchup() {
  const page = await openNewDeck(PIKACHU, true)
  await page.getByRole('button', { name: 'Matchups', exact: true }).click()
  await page.getByLabel('New opposing deck').fill('Dragapult')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Zappy against Dragapult' })).toBeVisible()
  return page
}

test('dates a game today when the app stays open overnight', async () => {
  const page = await openNewMatchup()
  const date = page.getByLabel('Date')
  const games = page.getByRole('list', { name: 'Games' }).getByRole('listitem')
  await page.getByLabel('Note', { exact: true }).fill('Late game')
  await page.clock.setFixedTime(new Date(2090, 0, 2, 12))
  await page.getByRole('button', { name: 'Win', exact: true }).click()
  await expect(games).toHaveCount(1)
  await expect(games.first()).toContainText('Jan 2, 2090')
  await expect(date).toHaveValue('2090-01-02')

  // An earlier date stays for the next game. Today's date, also when entered, does not.
  await date.fill('2090-01-01')
  await page.getByRole('button', { name: 'Loss', exact: true }).click()
  await expect(games).toHaveCount(2)
  await expect(date).toHaveValue('2090-01-01')
  await date.fill('2090-01-02')
  await page.clock.setFixedTime(new Date(2090, 0, 3, 12))
  await page.getByRole('button', { name: 'Tie', exact: true }).click()
  await expect(games).toHaveCount(3)
  await expect(games.first()).toContainText('Jan 3, 2090')
})

test('a double click does not remove the card list of an opposing deck', async () => {
  const page = await openNewMatchup()
  await page.getByRole('button', { name: 'Paste a list' }).click()
  const importer = page.getByRole('region', { name: 'Card list of the opposing deck' })
  await importer.getByRole('textbox').fill('4 Pikachu TEF 190')
  await importer.getByRole('button', { name: 'Preview' }).click()
  await importer.getByRole('button', { name: 'Save card list' }).click()
  await expect(page.getByText('4 of 60 cards')).toBeVisible()

  // The button that confirms appears below the right side of this one.
  const box = (await page.getByRole('button', { name: 'Remove list' }).boundingBox())!
  await page.mouse.dblclick(box.x + box.width * 0.85, box.y + box.height / 2)
  await expect(page.getByText('Remove the card list for good?')).toBeVisible()
  await expect(page.getByText('4 of 60 cards')).toBeVisible()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Yes, remove' }).click()
  await expect(page.getByRole('button', { name: 'Paste a list' })).toBeVisible()
})

test('shows beside the preview why a card list could not be saved', async () => {
  const page = await openNewMatchup()
  await page.getByRole('button', { name: 'Paste a list' }).click()
  const importer = page.getByRole('region', { name: 'Card list of the opposing deck' })
  await importer.getByRole('textbox').fill('40 Pikachu TEF 190\n40 Pikachu TEF 190')
  await importer.getByRole('button', { name: 'Preview' }).click()
  await importer.getByRole('button', { name: 'Save card list' }).click()
  await expect(importer.getByRole('alert')).toContainText('at most 60 copies')
  await expect(importer.getByRole('alert')).toBeInViewport()
})

test('keeps the plans of two decks apart when the deck changes on screen', async () => {
  const page = await openNewMatchup()
  const tab = (name: string) => page.getByRole('button', { name, exact: true })
  const plan = page.getByLabel('Plan', { exact: true })
  await plan.fill('Plan of Zappy')
  await tab('Decks').click()
  await page.getByLabel('New deck name').fill('Second')
  await page.keyboard.press('Enter')
  await tab('Matchups').click()
  await expect(page.getByRole('heading', { name: 'Second against Dragapult' })).toBeVisible()
  await expect(plan).toHaveValue('')
  await plan.fill('Plan of Second')

  await tab('Decks').click()
  const zappy = page.getByRole('listitem', { name: 'Zappy', exact: true })
  await zappy.getByRole('button', { name: 'Open' }).click()
  await tab('Matchups').click()
  await expect(page.getByRole('heading', { name: 'Zappy against Dragapult' })).toBeVisible()
  await expect(plan).toHaveValue('Plan of Zappy')
})

test('swaps printings and restores versions', async () => {
  // The same card twice, so the one with mark G is legal as a reprint.
  const page = await openNewDeck([
    { localId: '101', name: 'Pikachu', hp: 70, regulationMark: 'G' },
    { localId: '190', name: 'Pikachu', hp: 70, regulationMark: 'H' },
  ])
  const old = page.getByTestId('deck-sv05-101')
  const other = page.getByTestId('deck-sv05-190')
  await page
    .getByRole('button', { name: 'Add Pikachu, Set sv05 101 to the deck' })
    .click({ clickCount: 3 })
  await expect(old.getByTestId('copies')).toHaveText('3')

  await page.getByRole('button', { name: 'Versions' }).click()
  await page.getByLabel('Version name').fill('First try')
  await page.keyboard.press('Enter')
  const version = page.getByRole('listitem', { name: 'First try' })
  await expect(version).toContainText('3 cards')
  await page.getByRole('button', { name: 'Versions' }).click()

  await old.getByRole('button', { name: /^Swap printing/ }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()

  // Escape closes what is open in the panel first, then the card page.
  const cardPage = page.getByRole('article', { name: 'Card' })
  await old.getByRole('button', { name: 'Pikachu, Set sv05 101', exact: true }).click()
  await page.getByRole('button', { name: 'Versions' }).click()
  await page.getByLabel('Version name').press('Escape')
  await expect(page.getByLabel('Version name')).toHaveCount(0)
  await expect(cardPage).toBeVisible()
  await old.getByRole('button', { name: /^Swap printing/ }).click()
  await page.getByRole('button', { name: 'Cancel' }).press('Escape')
  await expect(page.getByRole('region', { name: 'Swap printing' })).toHaveCount(0)
  await expect(cardPage).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(cardPage).toHaveCount(0)

  await old.getByRole('button', { name: /^Swap printing/ }).click()
  await page.getByRole('button', { name: 'Use Pikachu, Set sv05 190' }).click()
  await expect(other.getByTestId('copies')).toHaveText('3')
  await expect(old).toHaveCount(0)

  await page.getByRole('button', { name: 'Versions' }).click()
  await version.getByRole('button', { name: 'Restore' }).click()
  await expect(old.getByTestId('copies')).toHaveText('3')
  await expect(other).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(other.getByTestId('copies')).toHaveText('3')

  await page.getByRole('button', { name: 'Versions' }).click()
  await version.getByRole('button', { name: 'Delete' }).click()
  await version.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(version).toHaveCount(0)
})

test('shows each card once, with its printings on the card page', async () => {
  // Three printings of one card, and another card with the same name.
  const pikachu = { name: 'Pikachu', hp: 70, regulationMark: 'H' }
  let page = await openNewDeck([
    { ...pikachu, localId: '101', rarity: 'Common' },
    { ...pikachu, localId: '150', hp: 50 },
    { ...pikachu, localId: '190', rarity: 'Ultra Rare' },
    { ...pikachu, localId: '200', rarity: 'Secret rare' },
  ])
  const count = () => page.getByTestId('result-count')
  const once = () => page.getByRole('checkbox', { name: 'One per card' })
  const tile = (number: string) => page.getByTestId(`sv05-${number}`)
  await expect(count()).toHaveText('5 cards')
  await expect(once()).not.toBeChecked()
  // A printing that will not be the one shown.
  await page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')

  await once().check()
  await expect(count()).toHaveText('3 cards (5 printings)')
  await expect(tile('190')).toHaveCount(0)
  await expect(tile('101')).toContainText('3 printings')
  await expect(tile('150')).not.toContainText('printing')
  // + adds the printing shown, and the number is that of all printings.
  await expect(tile('101').getByTitle('Copies in the deck')).toHaveText('1')
  await page.getByRole('button', { name: 'Add Pikachu, Set sv05 101 to the deck' }).click()
  await expect(tile('101').getByTitle('Copies in the deck')).toHaveText('2')
  await expect(page.getByTestId('deck-sv05-101').getByTestId('copies')).toHaveText('1')
  const box = (await tile('101').boundingBox())!
  const add = (await tile('101').getByRole('button', { name: /^Add/ }).boundingBox())!
  expect(add.y + add.height).toBeLessThanOrEqual(box.y + box.height)

  // It is not a filter, so clearing the filters keeps it.
  await page.getByRole('checkbox', { name: 'Ultra Rare' }).check()
  await expect(count()).toHaveText('1 card (1 printing)')
  await expect(tile('190')).toContainText('3 printings')
  await page.getByRole('button', { name: 'Clear' }).click()
  await expect(count()).toHaveText('3 cards (5 printings)')

  // Each printing is counted apart, so counting shows them all.
  await page.getByRole('checkbox', { name: 'Count my cards' }).check()
  await expect(count()).toHaveText('5 cards')
  await expect(once()).toBeDisabled()
  await expect(page.getByTitle('each printing is counted apart')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Count my cards' }).uncheck()
  await expect(count()).toHaveText('3 cards (5 printings)')

  // Choosing printings does not add steps for Back.
  const open = page.getByRole('button', { name: 'Pikachu, Set sv05 101', exact: true }).first()
  await open.click()
  const article = page.getByRole('article', { name: 'Card' })
  const printings = article.getByRole('region', { name: 'Printings' })
  const current = printings.locator('[aria-current="true"]')
  await expect(printings.getByRole('listitem')).toHaveCount(3)
  await expect(current).toContainText('Common')
  for (const [number, rarity] of [
    ['190', 'Ultra Rare'],
    ['200', 'Secret Rare'],
  ]) {
    await printings
      .getByRole('button', { name: `Pikachu, Set sv05 ${number}`, exact: true })
      .click()
    await expect(current).toContainText(rarity!)
    await expect(current).toContainText(number!)
  }
  // Another card is a new step, and has only one printing.
  await article.getByRole('button', { name: 'Pikachu, Set sv05 150', exact: true }).click()
  await expect(article).toContainText('50 HP')
  await expect(printings).toHaveCount(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(current).toContainText('200')
  // Choosing the printing that Back returns to goes back, so that Back is never without effect.
  await page
    .getByTestId('deck-sv05-190')
    .getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true })
    .click()
  await expect(current).toContainText('190')
  await printings.getByRole('button', { name: 'Pikachu, Set sv05 200', exact: true }).click()
  await expect(current).toContainText('200')
  await page.keyboard.press('Escape')
  await expect(article).toHaveCount(0)
  await expect(open).toBeFocused()

  // The choice is remembered.
  await app?.close()
  page = await launch()
  await expect(count()).toHaveText('3 cards (5 printings)')
  await expect(once()).toBeChecked()
  await once().uncheck()
  await expect(count()).toHaveText('5 cards')
})

test('imports a deck after a preview, and exports it', async () => {
  const page = await openNewDeck(PIKACHU, true)
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByRole('button', { name: 'Import from Pokémon TCG Live' }).click()
  const importer = page.getByRole('region', { name: 'Import a deck' })
  const status = importer.getByRole('status')
  const toCheck = importer.getByRole('list', { name: 'Lines to check' })
  await importer.getByRole('textbox').fill(`Pokémon: 4
3 Pikachu TEF 190
1 Pikachu TEF 190
2 Pikachu SSH 65
1 Missingno TEF 1

Trainer: 1
2 Mega SWSHALT 127

Total Cards: 10`)
  await importer.getByRole('button', { name: 'Preview' }).click()

  // What the app is not sure about is on screen before anything is saved.
  await expect(status).toHaveText('6 of 60 cards will be saved. 2 lines are left out.')
  await expect(importer).toContainText('announces 10 cards in total, but its lines add up to 9')
  await expect(importer).toContainText('2 lines match by set code, number and name')
  await expect(toCheck.getByRole('listitem')).toHaveCount(3)
  await expect(toCheck).toContainText('No card has this name. Left out.')
  await expect(page.getByLabel('Card for 2 Mega SWSHALT 127')).toHaveValue('me01-001')
  const unsure = page.getByLabel('Card for 2 Pikachu SSH 65')
  await expect(unsure).toHaveValue('')
  await unsure.selectOption('sv05-101')
  await expect(status).toHaveText('8 of 60 cards will be saved. 1 line is left out.')
  expect(await page.evaluate(() => window.api.listDecks())).toHaveLength(1)

  // Another text needs another preview.
  const field = importer.getByRole('textbox', { name: /paste it here/ })
  const text = await field.inputValue()
  await field.fill(`${text}\n`)
  await expect(toCheck).toHaveCount(0)
  await field.fill(text)
  await expect(status).toBeVisible()

  await importer.getByLabel('Name of the imported deck').fill('From Live')
  await importer.getByRole('button', { name: 'Save deck' }).click()
  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  await expect(panel.getByRole('heading', { name: 'From Live' })).toBeVisible()
  await expect(page.getByTestId('deck-count')).toHaveText('8 of 60 cards')
  await expect(page.getByTestId('deck-sv05-190').getByTestId('copies')).toHaveText('4')

  await panel.getByRole('button', { name: 'Export' }).click()
  const exported = `Pokémon: 2
2 Pikachu TEF 101
4 Pikachu TEF 190

Trainer: 1
2 Mega MEG 1

Total Cards: 8`
  await expect(panel.getByLabel('Deck text')).toHaveValue(exported)
  // The clipboard belongs to the person running the tests, so its text is put back.
  const before = await app!.evaluate(({ clipboard }) => clipboard.readText())
  await panel.getByRole('button', { name: 'Copy text' }).click()
  await expect(panel.getByText('Copied.')).toBeVisible()
  const clipboard = await app!.evaluate(async ({ clipboard }, before) => {
    const text = await clipboard.readText()
    await clipboard.writeText(before)
    return text
  }, before)
  expect(clipboard.replace(/\r\n/g, '\n')).toBe(exported)

  // The text follows the deck.
  await page.getByRole('button', { name: 'Add Pikachu, Set sv05 101 to the deck' }).click()
  await expect(panel.getByLabel('Deck text')).toHaveValue(/3 Pikachu TEF 101/)
  await expect(panel.getByText('Copied.')).toHaveCount(0)
})

const variants = (...names: ('normal' | 'reverse' | 'holo')[]) => ({
  normal: names.includes('normal'),
  reverse: names.includes('reverse'),
  holo: names.includes('holo'),
  wPromo: false,
})

/** 101 and 190 are the same card. 200 only shares their name. */
const COLLECTED: FakeCard[] = [
  {
    localId: '101',
    name: 'Pikachu',
    hp: 70,
    regulationMark: 'G',
    variants: variants('normal', 'reverse', 'holo'),
  },
  { localId: '190', name: 'Pikachu', hp: 70, regulationMark: 'H', variants: variants('holo') },
  { localId: '200', name: 'Pikachu', hp: 50, regulationMark: 'H', variants: variants('normal') },
  {
    localId: '201',
    name: 'Basic Fire Energy',
    category: 'Energy',
    regulationMark: 'H',
    variants: variants('normal', 'reverse'),
  },
]

test('counts owned cards while browsing, and keeps them', async () => {
  let page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  // Enough cards, because an update that loses many of them is refused.
  const others = Array.from({ length: 40 }, (_, index) => ({
    localId: String(300 + index),
    name: 'Eevee',
    hp: 50,
    regulationMark: 'H',
  }))
  await fakeInternet([...COLLECTED, ...others])
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await page.getByLabel('Search cards').fill('pika')
  await expect(page.getByTestId('result-count')).toHaveText('3 cards')

  const counting = () => page.getByRole('checkbox', { name: 'Count my cards' })
  const tile = (number: string) => page.getByTestId(`sv05-${number}`)
  const owned = (number: string, variant: string) =>
    tile(number).getByTestId(`owned-${variant}`).getByTestId('owned')
  await expect(tile('101')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Own one/ })).toHaveCount(0)
  await counting().check()

  // Only the variants that the card has, all of them inside the tile.
  await expect(tile('101').getByTestId(/^owned-/)).toHaveCount(3)
  await expect(tile('190').getByTestId(/^owned-/)).toHaveCount(1)
  const box = (await tile('101').boundingBox())!
  const last = (await tile('101').getByTestId('owned-reverse').boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual(box.y + box.height)

  const more = (variant: string, number: string) =>
    page.getByRole('button', { name: `Own one more ${variant} Pikachu, Set sv05 ${number}` })
  await more('Reverse holo', '101').click({ clickCount: 3 })
  await more('Normal', '101').click()
  await expect(owned('101', 'reverse')).toHaveText('3')
  await expect(owned('101', 'normal')).toHaveText('1')
  await expect(owned('101', 'holo')).toHaveText('0')
  const less = page.getByRole('button', { name: 'Own one less Normal Pikachu, Set sv05 101' })
  await less.click({ clickCount: 2 })
  await expect(owned('101', 'normal')).toHaveText('0')

  // A card that no longer matches stays until the next search, so nothing moves while clicking.
  const count = page.getByTestId('result-count')
  await page.getByRole('checkbox', { name: 'Not owned', exact: true }).check()
  await expect(count).toHaveText('2 cards')
  await more('Holo', '190').click()
  await expect(owned('190', 'holo')).toHaveText('1')
  await expect(count).toHaveText('2 cards')
  await expect(tile('190')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Not owned', exact: true }).uncheck()
  await page.getByRole('checkbox', { name: 'Owned', exact: true }).check()
  await expect(tile('200')).toHaveCount(0)
  await expect(count).toHaveText('2 cards')

  // The card page always shows them.
  await counting().uncheck()
  await page.getByRole('button', { name: 'Pikachu, Set sv05 101', exact: true }).click()
  const mine = page.getByRole('region', { name: 'In your collection' })
  await expect(mine.getByTestId('owned-reverse').getByTestId('owned')).toHaveText('3')
  await mine.getByRole('button', { name: /^Own one more Holo/ }).click()
  await expect(mine.getByTestId('owned-holo').getByTestId('owned')).toHaveText('1')
  await app?.close()

  page = await launch()
  await counting().check()
  await page.getByLabel('Search cards').fill('pika')
  await expect(owned('101', 'reverse')).toHaveText('3')
  await expect(owned('190', 'holo')).toHaveText('1')
  await expect(page.getByText('no longer in the card data')).toHaveCount(0)

  // Copies of a card that leaves the card data stay, and can still be removed.
  await fakeInternet([...COLLECTED.filter(({ localId }) => localId !== '190'), ...others])
  await page.getByRole('button', { name: 'Card data' }).click()
  await page.getByRole('button', { name: 'Update cards' }).click()
  await expect(page.getByTestId('last-update')).toContainText('1 removed')
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await page.getByText('1 owned card no longer in the card data').click()
  await page.getByRole('button', { name: 'Own one less Pikachu, Set sv05 190, Holo' }).click()
  await expect
    .poll(() => page.evaluate(async () => (await window.api.getCollection()).owned.length))
    .toBe(2)

  await breakActions('collection:change')
  await more('Holo', '101').click()
  await expect(page.getByRole('alert')).toContainText('disk full')
  await expect(owned('101', 'holo')).toHaveText('1')
})

test('lists the missing cards of a deck that mixes owned and unowned cards', async () => {
  const page = await openNewDeck(COLLECTED, true)
  const add = async (name: string, copies: number) => {
    const button = page.getByRole('button', { name: `Add ${name} to the deck` })
    for (let copy = 0; copy < copies; copy++) await button.click()
  }
  await add('Pikachu, Set sv05 101', 2)
  await add('Pikachu, Set sv05 190', 1)
  await add('Pikachu, Set sv05 200', 1)
  await add('Basic Fire Energy, Set sv05 201', 3)
  await add('Mega, Set me01 001', 1)
  await expect(page.getByTestId('deck-count')).toHaveText('8 of 60 cards')

  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  await panel.getByRole('button', { name: 'Missing' }).click()
  const right = async (part: typeof panel) => {
    const { x, width } = (await part.boundingBox())!
    return x + width
  }
  expect(await right(panel.getByRole('button', { name: 'Export' }))).toBeLessThan(
    await right(panel),
  )
  const total = page.getByTestId('missing-count')
  await expect(total).toHaveText('5 cards missing.')
  await expect(panel).toContainText('Basic Energy (3) always counts as owned.')

  // The list follows the collection. Two printings and two variants of one card add up.
  await page.getByRole('checkbox', { name: 'Count my cards' }).check()
  const own = (label: string) =>
    page.getByRole('button', { name: `Own one more ${label}`, exact: true }).click()
  await own('Reverse holo Pikachu, Set sv05 101')
  await own('Holo Pikachu, Set sv05 190')
  await own('Normal Mega, Set me01 001')
  await expect(total).toHaveText('2 cards missing.')
  const missing = panel.getByRole('table', { name: 'Missing' }).getByRole('row')
  await expect(missing).toHaveCount(3)
  await expect(missing.nth(1)).toHaveText(/TEF 101, TEF 190\s*321$/)
  await expect(missing.nth(2)).toHaveText(/TEF 200\s*101$/)
  await expect(panel.getByRole('table', { name: 'Owned' })).toContainText('Mega')
  await expect(panel.getByLabel('Missing cards as text')).toHaveValue(`Pokémon: 2
1 Pikachu TEF 101
1 Pikachu TEF 200

Total Cards: 2`)

  // Owned copies count for every deck, with a note when they cannot be in all of them at once.
  await own('Holo Pikachu, Set sv05 190')
  await own('Normal Pikachu, Set sv05 200')
  await expect(total).toHaveText('You own every card of this deck.')
  await expect(panel).not.toContainText('Not enough for all your decks')
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await panel.getByRole('button', { name: 'Missing' }).click()
  await panel.getByRole('button', { name: 'Missing' }).click()
  await expect(total).toHaveText('You own every card of this deck.')
  await expect(panel.getByRole('table', { name: 'Owned' })).toContainText(
    'Not enough for all your decks at once. Also in Zappy',
  )
})

test('shows prices of cards, decks and missing cards', async () => {
  const both = { normal: true, reverse: true, holo: false, wPromo: false }
  const priced = [
    { ...PIKACHU[1]!, variants: both, trend: { normal: 5, reverse: 7.5, masterBall: 1234.5 } },
    { localId: '200', name: 'Pikachu', hp: 50, regulationMark: 'H', trend: { normal: 0.2 } },
    { localId: '201', name: 'Eevee', hp: 60, regulationMark: 'H', variants: both },
  ]
  const page = await openNewDeck(priced, true)
  const deckPrice = page.getByRole('region', { name: 'Deck price' })
  const data = page.getByRole('button', { name: 'Card data' })
  const browse = page.getByRole('button', { name: 'Browse cards' })
  await expect(deckPrice).toContainText('No prices yet')
  const top = async () =>
    (await page
      .getByRole('region', { name: 'Deck', exact: true })
      .locator('.deck-contents')
      .boundingBox())!.y
  const before = await top()

  await data.click()
  await expect(page.getByTestId('price-status')).toHaveText('There are no prices on this PC yet.')
  await page.getByRole('button', { name: 'Download prices' }).click()
  await expect(page.getByTestId('price-result')).toHaveText('Checked the prices of 4 cards.')
  await expect(page.getByTestId('price-status')).toHaveText(
    '2 of 4 cards have a price. Cardmarket price trend, Dec 23, 2026.',
  )
  await page.getByRole('button', { name: 'Update prices' }).click()
  await expect(page.getByTestId('price-result')).toContainText('in the last 12 hours')

  await browse.click()
  const add = async (name: string, copies: number) => {
    const button = page.getByRole('button', { name: `Add ${name} to the deck` })
    for (let copy = 0; copy < copies; copy++) await button.click()
  }
  await add('Pikachu, Set sv05 190', 2)
  await expect(deckPrice.getByTestId('price-listed')).toHaveText('These printings: €10.00')
  await expect(deckPrice.getByTestId('price-cheapest')).toHaveText('Cheapest printings: €0.40')
  await add('Eevee, Set sv05 201', 1)
  await expect(deckPrice.getByTestId('price-listed')).toHaveText(
    'These printings: €10.00 + 1 card without a price',
  )
  await expect(deckPrice.getByTestId('price-listed')).toHaveAttribute('title', 'No price: Eevee')
  await expect(deckPrice).toContainText('Dec 23, 2026')
  expect(await top()).toBe(before)

  // One owned copy leaves one to pay for.
  await page.getByRole('checkbox', { name: 'Count my cards' }).check()
  await page.getByRole('button', { name: 'Own one more Normal Pikachu, Set sv05 190' }).click()
  await page.getByRole('button', { name: 'Missing', exact: true }).click()
  const cost = page.getByRole('region', { name: 'Price of the missing cards' })
  await expect(cost.getByTestId('price-listed')).toHaveText(
    'Missing, these printings: €5.00 + 1 card without a price',
  )
  const rows = page.getByRole('table', { name: 'Missing' }).getByRole('row')
  await expect(rows.filter({ hasText: 'Pikachu' })).toContainText('Cheapest: TEF 200, €0.20 each')
  await expect(rows.filter({ hasText: 'Eevee' })).toContainText('These printings: Unknown')
  await expect(rows.filter({ hasText: 'Eevee' })).toContainText('Cheapest: Unknown')

  await page.getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true }).first().click()
  const prices = page.getByRole('region', { name: 'Prices' })
  await expect(prices.getByTestId('price-normal')).toHaveText('Normal €5.00')
  await expect(prices.getByTestId('price-reverse')).toContainText('Reverse holo €7.50')
  await expect(prices.getByTestId('price-reverse')).toContainText('Master Ball €1,234.50')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Eevee, Set sv05 201', exact: true }).first().click()
  await expect(prices.getByTestId('price-normal')).toHaveText('Normal Unknown')
  await expect(prices).toContainText('No price is known')
  await expect(prices).not.toContainText('€')
})

test('stops downloading prices', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  // Prices that never arrive.
  await app!.evaluate(() => {
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))
      })
  })
  await page.getByRole('button', { name: 'Download prices' }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByTestId('price-result')).toContainText('The download was stopped.')
  await expect(page.getByRole('button', { name: 'Download prices' })).toBeEnabled()
})

test('previews a rotation, then warns about saved rules', async () => {
  const page = await openNewDeck(PIKACHU)
  await page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' }).click()
  const check = page.getByRole('region', { name: 'Deck check' })
  const tab = (name: string) => page.getByRole('navigation').getByRole('button', { name })
  await expect(check).toContainText('Add 59 cards.')

  await tab('Rotation').click()
  const rules = page.getByRole('list', { name: 'Rules by date' })
  const preview = page.getByRole('region', { name: 'Rotation preview' })
  const save = page.getByRole('button', { name: 'Save as a rule' })
  await expect(rules).toContainText('Now: marks H, I, J')
  await expect(preview).toContainText('None of your decks lose cards')
  await page.getByLabel('From', { exact: true }).fill('2090-04-10')
  await page.getByRole('checkbox', { name: 'H', exact: true }).uncheck()
  await expect(preview).toContainText('1 of your decks loses cards from Apr 10, 2090')
  await expect(preview.getByRole('listitem', { name: 'Zappy' })).toContainText('Set sv05 190')
  // A date that is not complete gives no preview.
  await page.getByLabel('From', { exact: true }).fill('')
  await expect(preview).toHaveCount(0)
  await expect(save).toBeDisabled()
  await page.getByLabel('From', { exact: true }).fill('2090-04-10')

  await save.click()
  await expect(rules).toContainText('Coming: marks I, J')
  await expect(save).toBeDisabled()
  await preview.getByRole('button', { name: 'Open' }).click()
  await expect(check).toContainText('Not legal from Apr 10, 2090: Pikachu Set sv05 190.')
  await tab('Decks').click()
  const deck = page.getByRole('listitem', { name: 'Zappy' })
  await expect(deck).toContainText('Not legal from Apr 10, 2090: Pikachu Set sv05 190')

  // Rules that already apply change every screen at once.
  await tab('Rotation').click()
  await page.getByLabel('From', { exact: true }).fill('2026-05-01')
  await expect(page.getByText('This date is not in the future')).toBeVisible()
  await save.click()
  await expect(rules).toContainText('Now: marks I, J')
  await expect(rules).toContainText('Overrides the official rules for this date: marks H, I, J')
  await tab('Browse cards').click()
  await expect(check).toContainText('Regulation mark H is not legal: Pikachu')
  await expect(page.getByTestId('sv05-190').getByText('Not legal', { exact: true })).toBeVisible()

  await tab('Rotation').click()
  const added = rules.getByRole('listitem', { name: 'Rules from May 1, 2026' })
  await added.getByRole('button', { name: 'Remove' }).click()
  await expect(added).toHaveCount(0)
  await tab('Decks').click()
  await expect(deck).not.toContainText('Not legal now')
})

test('downloads all pictures', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await page.getByRole('button', { name: 'Download all pictures' }).click()
  const result = page.getByTestId('picture-result')
  await expect(result).toHaveText('Saved 2 pictures. 1 card has no picture in any source.')
  expect(readdirSync(join(folder, 'images')).sort()).toEqual(['sv05-101.webp', 'sv05-190.webp'])
  await page.getByRole('button', { name: 'Download all pictures' }).click()
  await expect(result).toContainText('There were no new pictures to save.')
})

test('stops downloading pictures', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  // Pictures that never arrive.
  await app!.evaluate(() => {
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))
      })
  })
  await page.getByRole('button', { name: 'Download all pictures' }).click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByTestId('picture-result')).toContainText('The download was stopped.')
  await expect(page.getByRole('button', { name: 'Download all pictures' })).toBeEnabled()
})

test('saves pictures in the folder you choose', async () => {
  let page = await launch()
  await expect(page.getByTestId('picture-folder')).toHaveText(join(folder, 'images'))
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await expect(page.locator('li img')).toHaveCount(2)
  await expect.poll(() => readdirSync(join(folder, 'images')).length).toBe(2)
  await page.getByRole('button', { name: 'Card data' }).click()

  const choose = async (filePaths: string[]) => {
    await app!.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ canceled: !filePaths.length, filePaths })
    }, filePaths)
    await page.getByRole('button', { name: 'Browse…' }).click()
  }
  await choose([])
  await expect(page.getByTestId('picture-folder')).toHaveText(join(folder, 'images'))

  const chosen = join(folder, 'Pokemon card pictures')
  await choose([folder])
  await expect(page.getByTestId('picture-folder')).toHaveText(chosen)
  await expect(page.getByRole('button', { name: 'Browse…' })).toBeEnabled()
  expect(readdirSync(chosen).sort()).toEqual(['sv05-101.webp', 'sv05-190.webp'])
  expect(existsSync(join(folder, 'images'))).toBe(false)
  await app?.close()

  page = await launch()
  await page.getByRole('button', { name: 'Card data' }).click()
  await expect(page.getByTestId('picture-folder')).toHaveText(chosen)
})

test('finishes moving pictures at the next start', async () => {
  let page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  const old = join(folder, 'images')
  await expect.poll(() => existsSync(old) && readdirSync(old).length).toBe(2)
  await page.getByRole('button', { name: 'Card data' }).click()

  const chosen = join(folder, 'Pokemon card pictures')
  const inTheWay = join(chosen, 'sv05-101.webp')
  mkdirSync(inTheWay, { recursive: true })
  await app!.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, folder)
  await page.getByRole('button', { name: 'Browse…' }).click()
  await expect(page.getByRole('alert')).toContainText('try again the next time it starts')
  expect(readdirSync(old)).toEqual(['sv05-101.webp'])
  await app?.close()

  rmSync(inTheWay, { recursive: true })
  page = await launch()
  await expect.poll(() => existsSync(old)).toBe(false)
  expect(readdirSync(chosen).sort()).toEqual(['sv05-101.webp', 'sv05-190.webp'])
})

test('keeps your own data after a restart', async () => {
  let page = await launch()
  await page.evaluate(() => window.api.setSetting('testValue', 'Flabébé 100%'))
  await app?.close()

  page = await launch()
  expect(await page.evaluate(() => window.api.getSetting('testValue'))).toBe('Flabébé 100%')
})

test('keeps the interface away from the system', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  expect(
    await page.evaluate(() => ['require', 'process'].filter((name) => name in window)),
  ).toEqual([])
  await expect(
    page.evaluate(() => window.api.getSetting('unknown' as 'testValue')),
  ).rejects.toThrow()
  await expect(
    page.evaluate(() => window.api.searchCards({ text: 'x' } as never)),
  ).rejects.toThrow()
  await expect(page.evaluate(() => window.api.createDeck('  '))).rejects.toThrow()
  await expect(page.evaluate(() => window.api.getDeck('1' as never))).rejects.toThrow()
  await expect(
    page.evaluate(() => window.api.importDeck('x', [{ id: 'sv05-101', count: 0 }])),
  ).rejects.toThrow()
  await expect(
    page.evaluate(() => window.api.saveRuleChange({ from: 'soon', marks: ['H'] })),
  ).rejects.toThrow()
  await expect(
    page.evaluate(() =>
      window.api.addGame(1, 1, { result: 'win', playedOn: 'soon', wentFirst: null, note: '' }),
    ),
  ).rejects.toThrow()
  await expect(
    page.evaluate(() => window.api.changeOwned('sv05-101', 'normal', 0.5)),
  ).rejects.toThrow()
  await expect(page.evaluate(() => window.api.getDeckPrice('1' as never))).rejects.toThrow()
  await expect(
    page.evaluate(() => window.api.createBoard('x', { sides: {} } as never)),
  ).rejects.toThrow()
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1)
})

/** Enough different cards that the card list and the deck both scroll. */
const MANY: FakeCard[] = Array.from({ length: 120 }, (_, index) => ({
  localId: String(index + 101),
  name: `Mon${String.fromCharCode(65 + Math.floor(index / 26), 65 + (index % 26))}`,
  hp: 50,
  regulationMark: index % 2 ? 'G' : 'H',
}))

const setSize = (width: number, height: number) =>
  app!.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      BrowserWindow.getAllWindows()[0]!.setSize(width!, height!)
    },
    [width, height],
  )

test('shows a deck in three layouts, and remembers the last one', async () => {
  const page = await launch()
  await expect(page.getByTestId('card-count')).toBeVisible()
  await fakeInternet(PIKACHU)
  await page.getByRole('button', { name: 'Download cards' }).click()
  await expect(page.getByTestId('last-update')).toBeVisible()
  const tab = (name: string) =>
    page.getByRole('navigation').getByRole('button', { name, exact: true })
  const layouts = page.getByRole('group', { name: 'Layout' })
  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  const search = page.getByLabel('Search cards')
  const article = page.getByRole('article', { name: 'Card' })
  await tab('Browse cards').click()
  await expect(search).toBeVisible()
  await expect(layouts).toHaveCount(0)

  // The first deck opens large, on the left.
  await tab('Decks').click()
  await page.getByLabel('New deck name').fill('Zappy')
  await page.keyboard.press('Enter')
  const pressed = layouts.locator('[aria-pressed="true"]')
  await expect(pressed).toHaveText('Deck')
  const place = (await layouts.boundingBox())!
  const left = async (part: typeof panel) => (await part.boundingBox())!.x
  expect(await left(panel)).toBeLessThan(await left(search))

  // By click, by dragging and by keyboard.
  const add = page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' })
  await add.click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')
  const tile = page.getByTestId('sv05-190').getByRole('button', { name: 'Pikachu, Set sv05 190' })
  await tile.first().dragTo(panel)
  await expect(page.getByTestId('deck-count')).toHaveText('2 of 60 cards')
  await add.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('deck-count')).toHaveText('3 of 60 cards')
  const inDeck = page.getByTestId('deck-sv05-190')
  await expect(inDeck.locator('img')).toBeVisible()
  await expect(inDeck.getByTestId('copies')).toHaveText('3')

  // A card page takes the place of the card list.
  const openCard = inDeck.getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true })
  await openCard.click()
  await expect(article).toBeVisible()
  await expect(search).toBeHidden()
  await expect(panel).toBeVisible()
  expect(await left(panel)).toBeLessThan(await left(article))
  await page.keyboard.press('Escape')
  await expect(search).toBeVisible()

  // In "Deck only", the side opens for the card page and closes again.
  await layouts.getByRole('button', { name: 'Deck only' }).click()
  expect(await layouts.boundingBox()).toEqual(place)
  await expect(search).toBeHidden()
  await openCard.click()
  await expect(article).toBeVisible()
  await expect(search).toBeHidden()
  expect(await left(panel)).toBeLessThan(await left(article))
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(article).toHaveCount(0)
  await expect(search).toBeHidden()
  await expect(openCard).toBeFocused()

  // It is remembered. Closing the deck leaves the card browser alone.
  await page.reload()
  await tab('Decks').click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(pressed).toHaveText('Deck only')
  await page.getByRole('button', { name: 'Close deck' }).click()
  await expect(layouts).toHaveCount(0)
  await expect(search).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'Filters' })).toBeVisible()

  // Cards chosen on another screen need the card list.
  await tab('Decks').click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await tab('Sets').click()
  await page.getByRole('button', { name: /Set me01/ }).click()
  await expect(pressed).toHaveText('Deck')
  await expect(page.getByTestId('result-count')).toHaveText('1 card')
  await page.getByRole('button', { name: 'Filters (1)' }).click()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByTestId('result-count')).toHaveText('3 cards')
})

test('keeps the search, the places and the open card in another layout', async () => {
  const page = await openNewDeck(MANY)
  await page.evaluate(async () => {
    const [deck] = await window.api.listDecks()
    for (let number = 101; number <= 140; number++)
      await window.api.changeDeckCard(deck!.id, `sv05-${number}`, 1)
  })
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('40 of 60 cards')
  await page.getByLabel('Search cards').fill('mon')
  await expect(page.getByTestId('result-count')).toHaveText('120 cards')

  const cards = page.getByRole('region', { name: 'Cards' })
  await cards.evaluate((element) => element.scrollTo(0, element.scrollHeight / 2))
  const top = () =>
    cards.evaluate((element) => {
      const view = element.getBoundingClientRect()
      return [...element.querySelectorAll('li')].find((item) => {
        const { top, bottom } = item.getBoundingClientRect()
        return bottom > view.top + 20 && top < view.bottom
      })?.dataset['testid']
    })
  await expect.poll(top).toMatch(/^sv05-1[4-7]/)
  const place = (await top())!
  const contents = page.locator('.deck-contents')
  const scrolled = () => contents.evaluate((element) => element.scrollTop / element.scrollHeight)
  await contents.evaluate((element) => element.scrollTo(0, element.scrollHeight / 3))

  for (const layout of ['Deck', 'Cards', 'Deck only', 'Cards', 'Deck'] as const) {
    await chooseLayout(page, layout)
    await expect.poll(scrolled).toBeGreaterThan(0.25)
    await expect.poll(scrolled).toBeLessThan(0.4)
    if (layout === 'Deck only') continue
    await expect(page.getByTestId(place)).toBeInViewport()
    await expect(page.getByLabel('Search cards')).toHaveValue('mon')
  }

  // The open card stays, and the card list keeps its place behind it.
  await page.getByTestId(place).getByRole('button', { name: /^Mon/ }).click()
  const article = page.getByRole('article', { name: 'Card' })
  for (const layout of ['Cards', 'Deck only', 'Deck'] as const) {
    await chooseLayout(page, layout)
    await expect(article).toContainText('50 HP')
  }
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByTestId(place)).toBeInViewport()

  // Undo belongs to the deck, not to a layout.
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('39 of 60 cards')
})

test('tunes a large deck without moving its cards', async () => {
  const same = { name: 'Pikachu', hp: 70, regulationMark: 'H' }
  const page = await openNewDeck(
    [
      { ...same, localId: '101' },
      { ...same, localId: '190' },
      ...MANY.slice(0, 6).map((card, index) => ({ ...card, localId: String(200 + index) })),
    ],
    true,
    'Deck',
  )
  const add = (name: string) =>
    page.getByRole('button', { name: `Add ${name} to the deck` }).click()
  await add('Pikachu, Set sv05 101')
  await add('Mega, Set me01 001')
  await expect(page.getByTestId('deck-count')).toHaveText('2 of 60 cards')
  const card = page.getByTestId('deck-sv05-101')
  const trainer = page.getByTestId('deck-me01-001')
  const minus = card.getByRole('button', { name: /^Remove one/ })
  const plus = card.getByRole('button', { name: /^Add one/ })
  const check = page.getByRole('button', { name: /problem/ })
  const undo = page.getByRole('button', { name: 'Undo', exact: true })

  // Small groups share a row, and counts and labels move nothing.
  const boxes = async () => [
    await minus.boundingBox(),
    await plus.boundingBox(),
    await trainer.boundingBox(),
    await undo.boundingBox(),
    await check.boundingBox().then((box) => box && { x: box.x, y: box.y }),
  ]
  const before = await boxes()
  expect((await trainer.boundingBox())!.y).toBe((await card.boundingBox())!.y)
  for (let copy = 0; copy < 10; copy++) await plus.click()
  await expect(card.getByTestId('copies')).toHaveText('11')
  await expect(card).toContainText('Too many')
  expect(await boxes()).toEqual(before)
  for (let copy = 0; copy < 11; copy++) await minus.click()
  await expect(card.getByTestId('copies')).toHaveText('0')
  await expect(card.getByRole('button', { name: /^Swap/ })).toHaveCount(0)
  expect((await boxes()).slice(0, 4)).toEqual(before.slice(0, 4))
  // It says that it is gone, instead of showing a number of copies.
  await expect(card.getByText('Removed')).toBeVisible()
  await expect(card.getByTestId('copies')).toBeHidden()
  await undo.click()
  await expect(card).not.toContainText('Removed')
  await expect(card.getByTestId('copies')).toHaveText('1')

  // The details open beside the cards.
  const details = page.getByRole('region', { name: 'Deck check' })
  await expect(details).toHaveCount(0)
  await check.click()
  await expect(details).toContainText('Add 58 cards.')
  await expect(card).toBeVisible()
  await page.getByRole('button', { name: 'Export' }).click()
  await expect(details).toHaveCount(0)
  await expect(page.getByLabel('Deck text')).toBeVisible()
  await expect(card).toBeVisible()
  await page.getByLabel('Deck text').press('Escape')
  await expect(page.getByLabel('Deck text')).toHaveCount(0)

  // The last copy can be removed while its printings are shown.
  await card.getByRole('button', { name: /^Swap printing/ }).dblclick()
  const swap = page.getByRole('region', { name: 'Swap printing' })
  const use = swap.getByRole('button', { name: 'Use Pikachu, Set sv05 190' })
  await expect(use).toBeEnabled()
  await minus.click()
  await expect(swap).toContainText('No copies of Pikachu TEF 101 are left')
  await expect(use).toBeDisabled()
  await plus.click()
  await use.click()
  await expect(page.getByTestId('deck-sv05-190').getByTestId('copies')).toHaveText('1')
  await expect(card).toHaveCount(0)

  await page.getByRole('button', { name: 'List', exact: true }).click()
  await expect(trainer.locator('img')).toHaveCount(0)
  // Each size of the deck has its own view.
  await chooseLayout(page, 'Cards')
  await page.getByRole('button', { name: 'Images', exact: true }).click()
  await chooseLayout(page, 'Deck')
  await expect(trainer.locator('img')).toHaveCount(0)
})

test('every layout works in the smallest window', async () => {
  const page = await openNewDeck(MANY)
  await setSize(900, 600)
  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  await page.getByRole('button', { name: 'Add MonAA, Set sv05 101 to the deck' }).click()
  const card = page.getByTestId('deck-sv05-101')
  for (const layout of ['Cards', 'Deck', 'Deck only'] as const) {
    await chooseLayout(page, layout)
    await expect(card.getByRole('button', { name: /^Add one/ })).toBeInViewport({ ratio: 1 })
    const outside = await panel.evaluate((element) => {
      const { right } = element.getBoundingClientRect()
      return [...element.querySelectorAll('button')]
        .filter((button) => button.getBoundingClientRect().right > right)
        .map((button) => button.textContent)
    })
    expect(outside).toEqual([])
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0)
  }

  // Two cards beside each other at the side. The first card of all is Mega.
  await chooseLayout(page, 'Deck')
  const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y
  expect(await y('sv05-102')).toBe(await y('sv05-103'))
  // There is no room beside the cards, so the details take their place.
  await page.getByRole('button', { name: 'Versions' }).click()
  await expect(page.getByLabel('Version name')).toBeInViewport()
  await expect(card).toBeHidden()
  await page.getByLabel('Version name').press('Escape')
  await expect(card).toBeVisible()
})

test('a double click that opens a card in "Deck only" does not reach what moved', async () => {
  const page = await openNewDeck(MANY)
  await setSize(1100, 700)
  await page.getByRole('button', { name: 'Add MonAA, Set sv05 101 to the deck' }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')
  await chooseLayout(page, 'Deck only')
  // Not the empty box that is there until the picture is requested.
  const picture = page.getByTestId('deck-sv05-101').locator('img.picture')
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  const article = page.getByRole('article', { name: 'Card' })
  const { x, y } = (await picture.boundingBox())!

  await picture.dblclick({ position: { x: 20, y: 10 } })
  await expect(article).toContainText('50 HP')
  // The bar became higher, so Undo is now where the picture was.
  const box = (await undo.boundingBox())!
  expect(x + 20).toBeGreaterThan(box.x)
  expect(x + 20).toBeLessThan(box.x + box.width)
  expect(y + 10).toBeGreaterThan(box.y)
  expect(y + 10).toBeLessThan(box.y + box.height)
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')
  // A click of its own still works.
  await undo.click()
  await expect(page.getByTestId('deck-count')).toHaveText('0 of 60 cards')
})

test('the printings of a removed card do not come back with the card', async () => {
  const same = { name: 'Pikachu', hp: 70, regulationMark: 'H' }
  const page = await openNewDeck(
    [
      { ...same, localId: '101' },
      { ...same, localId: '190' },
    ],
    false,
    'Deck',
  )
  const add = page.getByRole('button', { name: 'Add Pikachu, Set sv05 101 to the deck' })
  await add.click()
  const card = page.getByTestId('deck-sv05-101')
  const swap = page.getByRole('region', { name: 'Swap printing' })
  await card.getByRole('button', { name: /^Swap printing/ }).click()
  await expect(swap).toBeVisible()
  await card.getByRole('button', { name: /^Remove one/ }).click()
  await add.hover()
  await expect(card).toHaveCount(0)
  await expect(swap).toHaveCount(0)
  await add.click()
  await expect(card.getByTestId('copies')).toHaveText('1')
  await expect(swap).toHaveCount(0)
  await expect(add).toBeFocused()
})

test('the deck keeps its place while a detail hides it', async () => {
  const page = await openNewDeck(MANY, false, 'Deck')
  await page.evaluate(async () => {
    const [deck] = await window.api.listDecks()
    for (let number = 101; number <= 140; number++)
      await window.api.changeDeckCard(deck!.id, `sv05-${number}`, 1)
  })
  await page.getByRole('button', { name: 'Decks', exact: true }).click()
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('40 of 60 cards')
  const contents = page.locator('.deck-contents')
  const scrolled = () =>
    contents.evaluate((element) => element.scrollTop / (element.scrollHeight || 1))
  const missing = page.getByRole('button', { name: 'Missing', exact: true })
  await missing.click()
  await contents.evaluate((element) => element.scrollTo(0, element.scrollHeight / 3))
  await expect.poll(scrolled).toBeGreaterThan(0.3)

  // Hidden by the change of the layout.
  await chooseLayout(page, 'Cards')
  await expect(contents).toBeHidden()
  await missing.click()
  await expect.poll(scrolled).toBeGreaterThan(0.25)
  await expect.poll(scrolled).toBeLessThan(0.4)
  // Hidden before it.
  await missing.click()
  await expect(contents).toBeHidden()
  await chooseLayout(page, 'Deck')
  await expect.poll(scrolled).toBeGreaterThan(0.25)
  await expect.poll(scrolled).toBeLessThan(0.4)
})

test('an empty deck in "Deck only" offers the card list', async () => {
  const page = await openNewDeck(PIKACHU, false, 'Deck only')
  const add = page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' })
  await expect(add).toBeHidden()
  await page.getByRole('button', { name: 'Show cards to add' }).click()
  await add.click()
  await expect(page.getByTestId('deck-count')).toHaveText('1 of 60 cards')
})

test('a tenth Energy does not move the next group in a low window', async () => {
  const energy = { category: 'Energy', regulationMark: 'H' }
  const page = await openNewDeck(
    [
      { ...energy, localId: '101', name: 'Basic Fire Energy', energyType: 'Basic' },
      { ...energy, localId: '102', name: 'Mist Energy', energyType: 'Special' },
    ],
    false,
    'Deck',
  )
  await setSize(900, 600)
  await page.getByRole('button', { name: 'Add Mist Energy, Set sv05 102 to the deck' }).click()
  const add = page.getByRole('button', { name: 'Add Basic Fire Energy, Set sv05 101 to the deck' })
  for (let copy = 0; copy < 9; copy++) await add.click()
  await expect(page.getByRole('heading', { name: 'Basic Energy (9)' })).toBeVisible()
  const special = page.getByTestId('deck-sv05-102')
  const before = await special.boundingBox()
  await add.click()
  await expect(page.getByRole('heading', { name: 'Basic Energy (10)' })).toBeVisible()
  expect(await special.boundingBox()).toEqual(before)
})

test('filters the narrow card list, and Escape closes one thing at a time', async () => {
  const page = await openNewDeck(MANY, false, 'Deck')
  await setSize(900, 600)
  const count = page.getByTestId('result-count')
  const cards = page.getByRole('region', { name: 'Cards' })
  const filters = page.getByRole('complementary', { name: 'Filters' })
  const button = page.getByRole('button', { name: /^Filters/ })
  const search = page.getByLabel('Search cards')
  const article = page.getByRole('article', { name: 'Card' })
  await expect(count).toHaveText('121 cards')
  for (const control of [search, page.getByLabel('One per card'), page.getByLabel('Sort by')])
    await expect(control).toBeInViewport({ ratio: 1 })
  await cards.evaluate((element) => element.scrollTo(0, 900))
  const scrolled = () => cards.evaluate((element) => element.scrollTop)

  // The covered cards cannot be reached, and keep their place.
  await expect(filters).toHaveCount(0)
  await expect(button).toHaveText('Filters')
  await button.press('Enter')
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(filters).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Attacks and text too')).toBeFocused()
  await cards.evaluate((element) => element.focus())
  await expect(cards).not.toBeFocused()
  await page.getByLabel('Attacks and text too').focus()
  await page.keyboard.press('Escape')
  await expect(filters).toHaveCount(0)
  await expect(button).toBeFocused()
  expect(await scrolled()).toBe(900)

  // The filters keep their place too, also below a card page.
  const filtersScrolled = () => filters.evaluate((element) => element.scrollTop)
  await button.click()
  await filters.evaluate((element) => element.scrollTo(0, 200))
  await button.click()
  await expect(filters).toHaveCount(0)
  await button.click()
  expect(await filtersScrolled()).toBe(200)

  // Escape in the search field closes the filters and keeps the text.
  await filters.getByRole('checkbox', { name: 'H', exact: true }).check()
  await filters.getByRole('checkbox', { name: 'Pokémon', exact: true }).check()
  await expect(button).toHaveText('Filters (2)')
  // Half of the 120, without 149, which corrections.json gives another mark.
  await expect(count).toHaveText('59 cards')
  await search.fill('monaa')
  await expect(count).toHaveText('1 card')
  await search.press('Escape')
  await expect(filters).toHaveCount(0)
  await expect(search).toHaveValue('monaa')
  await expect(search).toBeFocused()

  // A card page covers the open filters. The first Escape closes only the page.
  await page.getByRole('button', { name: 'Add MonAA, Set sv05 101 to the deck' }).click()
  await button.click()
  await filters.evaluate((element) => element.scrollTo(0, 150))
  await page
    .getByTestId('deck-sv05-101')
    .getByRole('button', { name: 'MonAA, Set sv05 101', exact: true })
    .click()
  await expect(article).toBeVisible()
  await expect(filters).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(article).toHaveCount(0)
  await expect(filters).toBeVisible()
  expect(await filtersScrolled()).toBe(150)
  await page.keyboard.press('Escape')
  await expect(filters).toHaveCount(0)

  // Cards chosen on another screen are not covered.
  await button.click()
  await page.getByRole('button', { name: 'Sets', exact: true }).click()
  await page.getByRole('button', { name: /Set me01/ }).click()
  await expect(page.getByTestId('me01-001')).toBeInViewport()
  await expect(filters).toHaveCount(0)

  // In "Cards" the same filters are beside the list, and do not cover it after that.
  await button.click()
  await chooseLayout(page, 'Cards')
  await expect(button).toHaveCount(0)
  await expect(filters.getByRole('checkbox', { name: 'Set me01' })).toBeChecked()
  await chooseLayout(page, 'Deck')
  await expect(button).toHaveText('Filters (1)')
  await expect(filters).toHaveCount(0)
})

test('dragging a card out of the deck removes one copy', async () => {
  const page = await openNewDeck(PIKACHU)
  const count = page.getByTestId('deck-count')
  const list = page.getByRole('region', { name: 'Cards' })
  const panel = page.getByRole('region', { name: 'Deck', exact: true })
  const inDeck = page.getByTestId('deck-sv05-190')
  const card = inDeck.getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true })
  const add = page.getByRole('button', { name: 'Add Pikachu, Set sv05 190 to the deck' })
  await add.click({ clickCount: 3 })
  await expect(count).toHaveText('3 of 60 cards')

  await card.dragTo(list)
  await expect(count).toHaveText('2 of 60 cards')
  await chooseLayout(page, 'Deck')
  // Neither the deck itself nor a card of the list changes anything.
  await card.dragTo(page.getByRole('heading', { name: 'Zappy' }))
  await page
    .getByTestId('sv05-190')
    .getByRole('button', { name: 'Pikachu, Set sv05 190', exact: true })
    .dragTo(page.getByTestId('sv05-101'))
  await expect(count).toHaveText('2 of 60 cards')
  // The open filters are part of the card list.
  await page.getByRole('button', { name: 'Filters' }).click()
  await card.dragTo(page.getByRole('complementary', { name: 'Filters' }))
  await expect(count).toHaveText('1 of 60 cards')
  await page.keyboard.press('Escape')
  await card.dragTo(list)
  await expect(count).toHaveText('0 of 60 cards')
  await expect(inDeck).toHaveCount(0)
  await expect(page.locator('.dropping')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(count).toHaveText('1 of 60 cards')
  await expect(panel).toBeVisible()
})

for (const layout of ['Cards', 'Deck'] as const)
  test(`builds a deck of 60 cards in "${layout}"`, async () => {
    const page = await openNewDeck(MANY, false, layout)
    const count = page.getByTestId('deck-count')
    const panel = page.getByRole('region', { name: 'Deck', exact: true })
    const search = page.getByLabel('Search cards')
    for (let index = 0; index < 15; index++) {
      const { name, localId } = MANY[index * 2]!
      const label = `${name}, Set sv05 ${localId}`
      const add = page.getByRole('button', { name: `Add ${label} to the deck` })
      await search.fill(name)
      await expect(page.getByTestId('result-count')).toHaveText('1 card')
      // By dragging, by keyboard and by click.
      await page
        .getByTestId(`sv05-${localId}`)
        .getByRole('button', { name: label, exact: true })
        .dragTo(panel)
      await expect(count).toHaveText(`${index * 4 + 1} of 60 cards`)
      await add.press('Enter')
      await add.click({ clickCount: 2 })
      await expect(count).toHaveText(`${index * 4 + 4} of 60 cards`)
    }
    if (layout === 'Deck')
      await expect(page.getByRole('button', { name: 'Ready', exact: true })).toBeVisible()
    else await expect(page.getByText('Ready to play in Standard')).toBeVisible()
  })

test('the card page and the toolbar fit in the narrow side', async () => {
  const step = (localId: string, name: string, stage: string, evolveFrom?: string) => ({
    localId,
    name,
    stage,
    evolveFrom,
    hp: 60,
    regulationMark: 'H',
  })
  const page = await openNewDeck(
    [
      step('101', 'Charmander', 'Basic'),
      step('102', 'Charmeleon', 'Stage1', 'Charmander'),
      step('103', 'Charizard', 'Stage2', 'Charmeleon'),
    ],
    false,
    'Deck',
  )
  await setSize(900, 600)
  const overflow = (selector: string) =>
    page.locator(selector).evaluate((element) => element.scrollWidth - element.clientWidth)
  const list = page.locator('.card-area')
  const before = await list.boundingBox()
  await page.getByLabel('Search cards').fill('charizard')
  await expect(page.getByTestId('result-count')).toHaveText('1 card')
  await page.getByLabel('One per card').check()
  await expect(page.getByTestId('result-count')).toHaveText('1 card (1 printing)')
  expect(await list.boundingBox()).toEqual(before)
  expect(await overflow('.results')).toBe(0)
  await page.getByRole('button', { name: 'Filters' }).click()
  expect(await overflow('.card-area aside')).toBe(0)
  await page.keyboard.press('Escape')

  await page
    .getByTestId('sv05-103')
    .getByRole('button', { name: 'Charizard, Set sv05 103', exact: true })
    .click()
  const steps = page.locator('.evolution > li')
  await expect(steps).toHaveCount(3)
  expect(await overflow('.card-screen')).toBe(0)
  const boxes = await Promise.all([0, 1].map((index) => steps.nth(index).boundingBox()))
  expect(boxes[1]!.x).toBe(boxes[0]!.x)
  expect(boxes[1]!.y).toBeGreaterThan(boxes[0]!.y)
})

const BOARD_CARDS: FakeCard[] = [
  {
    localId: '001',
    name: 'Charmander',
    hp: 70,
    regulationMark: 'H',
    types: ['Fire'],
    attacks: [
      { name: 'Ember', cost: ['Fire'], damage: 60 },
      { name: 'Flare', cost: [], damage: '30×', effect: 'Flip 3 coins.' },
    ],
  },
  {
    localId: '002',
    name: 'Charmeleon',
    hp: 100,
    regulationMark: 'H',
    stage: 'Stage1',
    evolveFrom: 'Charmander',
    types: ['Fire'],
    attacks: [{ name: 'Fireball', cost: [], damage: 100 }],
  },
  {
    localId: '003',
    name: 'Tangela',
    hp: 210,
    regulationMark: 'H',
    types: ['Grass'],
    weaknesses: [{ type: 'Fire', value: '×2' }],
    resistances: [{ type: 'Fire', value: '-30' }],
    abilities: [{ type: 'Ability', name: 'Thick Vines', effect: 'It takes 20 less damage.' }],
    attacks: [{ name: 'Vine', cost: [], damage: 40 }],
  },
  {
    localId: '004',
    name: 'Basic Fire Energy',
    regulationMark: 'H',
    category: 'Energy',
    energyType: 'Normal',
  },
]

/** The Board, with a deck of Charmander, Charmeleon and Energy for the user. */
async function openBoard(cards = BOARD_CARDS) {
  const page = await openNewDeck(cards)
  for (const card of ['Charmander, Set sv05 001', 'Charmeleon, Set sv05 002']) {
    await page.getByRole('button', { name: `Add ${card} to the deck` }).click()
  }
  await page
    .getByRole('button', { name: 'Add Basic Fire Energy, Set sv05 004 to the deck' })
    .click()
  await expect(page.getByTestId('deck-count')).toHaveText('3 of 60 cards')
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  const you = page.getByRole('region', { name: 'You', exact: true })
  await you.getByLabel('You', { exact: true }).selectOption('Zappy')
  return { page, you, opponent: page.getByRole('region', { name: 'Opponent', exact: true }) }
}

/** Puts a Pokémon on the board that is in no deck. */
async function placeOther(page: Page, slot: string, search: string, name: string) {
  await page.getByRole('button', { name: slot }).first().click()
  await page.getByRole('searchbox', { name: 'Find a Pokémon' }).fill(search)
  await page.getByRole('list', { name: 'Found Pokémon' }).getByRole('button', { name }).click()
}

test('sets up a board, and shows what every attack does on it', async () => {
  const { page, you, opponent } = await openBoard()
  const own = page.getByRole('region', { name: 'Attacks of your Active Pokémon' })
  const theirs = page.getByRole('region', { name: 'Attacks of the opponent’s Active Pokémon' })
  const ember = own.getByRole('article', { name: 'Ember' })
  const damage = ember.getByTestId('attack-damage')
  await expect(own).toContainText('There is no Active Pokémon.')

  // The deck is offered without typing.
  await you.getByRole('button', { name: 'Choose Your Active Pokémon' }).click()
  await expect(page.getByRole('searchbox', { name: 'Find a Pokémon' })).toBeFocused()
  await page.getByRole('button', { name: /^Charmander/ }).click()
  const active = you.getByRole('article', { name: 'Your Active Pokémon' })
  await expect(active).toContainText('Charmander')
  await expect(ember).toContainText('There is no target.')
  await expect(ember).toContainText('Not enough Energy')

  const details = page.getByRole('region', { name: 'Charmander', exact: true })
  await details.getByRole('button', { name: 'Attach Energy' }).click()
  // The second click of a double click attaches another copy, and nothing else.
  await details.getByRole('button', { name: /^Basic Fire Energy/ }).dblclick()
  await expect(active.getByRole('img', { name: 'Fire' })).toHaveCount(2)
  await expect(page.getByTestId('you-extra')).toContainText(
    'Basic Fire Energy (2 used, 1 in the deck)',
  )
  await details.getByRole('button', { name: 'Remove one Basic Fire Energy' }).click()
  await expect(page.getByTestId('you-extra')).toBeHidden()
  await expect(ember).not.toContainText('Not enough Energy')

  // (60 × 2) − 30, but the Ability is not counted yet.
  await placeOther(page, 'Choose Opponent’s Active Pokémon', 'tang', 'Tangela')
  await expect(damage).toHaveText('90?')
  await expect(ember.getByTestId('attack-outcome')).toHaveText(
    '120 of 210 HP left · 3 hits to Knock Out',
  )
  await expect(ember.getByTestId('attack-incomplete')).toContainText('1 text not counted')
  await expect(theirs.getByTestId('attack-damage')).toHaveText('40?')
  await own.getByText('Other texts in play').click()
  const vines = own.getByRole('listitem', { name: 'Tangela, Thick Vines' })
  await vines.getByLabel('What it does').selectOption('Changes the damage, after Resistance')
  await expect(damage).toHaveText('90?')
  await vines.getByLabel('Amount, + or −').fill('-20')
  await expect(damage).toHaveText('70')
  await expect(ember.getByTestId('attack-incomplete')).toBeHidden()
  await ember.getByText('Steps').click()
  await expect(ember.getByRole('table')).toContainText('−20 Tangela')

  // An attack that depends on its text has no number until the user enters it.
  const flare = own.getByRole('article', { name: 'Flare' })
  await expect(flare.getByTestId('attack-damage')).toHaveText('?')
  await flare.getByText('Text and steps').click()
  await flare.getByLabel('Base damage').fill('90')
  await expect(flare.getByTestId('attack-damage')).toHaveText('130?')
  await flare.getByLabel('This is all that the text does').check()
  await expect(flare.getByTestId('attack-damage')).toHaveText('130')
  await expect(flare.getByTestId('attack-entered')).toBeVisible()
  await expect(ember.getByTestId('attack-entered')).toBeHidden()

  // Damage on the board counts at once.
  const target = opponent.getByRole('article', { name: 'Opponent’s Active Pokémon' })
  await target.getByRole('button', { name: /^10 more damage/ }).click({ clickCount: 3 })
  await expect(target.getByTestId('taken')).toHaveText('30')
  await page.getByLabel('Damage on it').fill('140')
  await expect(target.getByTestId('taken')).toHaveText('140')
  await expect(ember.getByTestId('attack-outcome')).toContainText('Knocks Out')
  // Typing is one step for Undo.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(target.getByTestId('taken')).toHaveText('30')

  // Conditions replace each other, and end when the Pokémon evolves.
  await active.getByRole('button', { name: 'Charmander' }).first().click()
  await details.getByLabel('Asleep').check()
  await expect(ember).toContainText('Asleep, so it cannot attack.')
  await details.getByLabel('Confused').check()
  await expect(details.getByLabel('Asleep')).not.toBeChecked()
  await expect(active.getByTestId('attached')).toContainText('Confused')
  await details.getByRole('button', { name: 'Evolve' }).click()
  await page.getByRole('button', { name: /^Charmeleon/ }).click()
  await expect(active).toContainText('Charmeleon')
  await expect(active.getByTestId('attached')).not.toContainText('Confused')
  await expect(active.getByRole('img', { name: 'Fire' })).toHaveCount(1)
  // What was entered for another attacker does not count for this one.
  await expect(own.getByTestId('attack-damage')).toHaveText('170?')

  // Escape closes the details, and the focus returns to the Pokémon.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'Charmeleon', exact: true })).toBeHidden()
  await expect(active.getByRole('button', { name: 'Charmeleon' }).first()).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(active).toContainText('Charmander')
})

test('counts the cards in play, and says what each of them does', async () => {
  const stadium = {
    localId: '005',
    name: 'Lively Stadium',
    regulationMark: 'H',
    category: 'Trainer',
    trainerType: 'Stadium',
    effect: "Each Basic Pokémon in play (both yours and your opponent's) gets +30 HP.",
  }
  const guard = {
    localId: '006',
    name: 'Furfrou',
    hp: 100,
    regulationMark: 'H',
    types: ['Colorless'],
    abilities: [
      {
        type: 'Ability',
        name: 'Fur Coat',
        effect:
          'This Pokémon takes 20 less damage from attacks (after applying Weakness and Resistance).',
      },
      { type: 'Ability', name: 'Fetch', effect: 'Once during your turn, you may draw a card.' },
    ],
    attacks: [{ name: 'Bite', cost: [], damage: 30 }],
  }
  const { page, opponent } = await openBoard([...BOARD_CARDS, stadium, guard])
  await placeOther(page, 'Choose Your Active Pokémon', 'charmel', 'Charmeleon')
  await placeOther(page, 'Choose Opponent’s Active Pokémon', 'furf', 'Furfrou')
  const own = page.getByRole('region', { name: 'Attacks of your Active Pokémon' })
  await expect(own.getByTestId('attack-damage')).toHaveText('80')
  await expect(own.getByTestId('attack-incomplete')).toBeHidden()

  await page.getByRole('group', { name: 'Stadium' }).getByRole('button', { name: 'Choose' }).click()
  await page.getByRole('searchbox', { name: 'Find a Stadium' }).fill('live')
  await page.getByRole('button', { name: /^Lively Stadium/ }).click()
  await expect(own.getByTestId('attack-outcome')).toContainText('50 of 130 HP left')
  await expect(opponent.getByRole('article', { name: 'Opponent’s Active Pokémon' })).toContainText(
    '/130',
  )
  await own.getByText('Other texts in play').click()
  const counted = own.getByRole('region', { name: 'Counted by the app' })
  await expect(counted.getByRole('listitem', { name: 'Furfrou, Fur Coat' })).toContainText(
    '−20 after Resistance',
  )
  await expect(counted.getByRole('listitem', { name: 'Lively Stadium' })).toContainText('+30 HP')
  await expect(own.getByRole('region', { name: 'Never change damage' })).toContainText('Fetch')
  await expect(own.getByLabel('What it does')).toHaveCount(0)

  await page.getByLabel('First turn of the game').check()
  await expect(own).toContainText('cannot attack on their first turn')

  await setSize(900, 600)
  for (const name of ['.board', '.board-column']) {
    const tooWide = () =>
      page.locator(name).evaluate((element) => element.scrollWidth - element.clientWidth)
    await expect.poll(tooWide).toBeLessThanOrEqual(0)
  }
})

test('moves Pokémon on the board, and notices a changed deck', async () => {
  const { page, you, opponent } = await openBoard()
  await placeOther(page, 'Choose Your Active Pokémon', 'charmel', 'Charmeleon')
  await placeOther(page, 'Choose Opponent’s Active Pokémon', 'charma', 'Charmander')
  await placeOther(page, 'Add a Pokémon to Opponent’s Bench', 'tang', 'Tangela')
  const own = page.getByRole('region', { name: 'Attacks of your Active Pokémon' })
  const damage = own.getByTestId('attack-damage')
  await expect(damage).toHaveText('100?')
  // An attack without text cannot hit the Bench.
  await own.getByLabel('Target').selectOption('Tangela (Bench 1)')
  await expect(own.getByTestId('attack-outcome')).toHaveText(
    'This attack can only hit the Active Pokémon.',
  )
  await page.getByRole('button', { name: 'Move to the Active Spot' }).click()
  await expect(opponent.getByRole('article', { name: 'Opponent’s Active' })).toContainText(
    'Tangela',
  )
  await expect(opponent.getByRole('article', { name: 'Opponent’s Bench 1' })).toContainText(
    'Charmander',
  )
  await expect(damage).toHaveText('170?')

  // The rest of the position.
  await you.getByLabel('Prizes').fill('2')
  await you.getByLabel('Bench size').selectOption('8')
  await expect(you.getByRole('list', { name: 'Your Bench' }).getByRole('listitem')).toHaveCount(8)
  await you.getByRole('button', { name: 'Discard (0)' }).click()
  await page.getByRole('button', { name: /^Basic Fire Energy/ }).click()
  await expect(you.getByRole('button', { name: 'Discard (1)' })).toBeVisible()
  await page.getByRole('group', { name: 'Turn' }).getByRole('button', { name: 'Opponent' }).click()

  // The board keeps its copy of the list until the user takes the new one.
  const useList = page.getByRole('button', { name: 'Use the changed list' })
  await expect(useList).toBeHidden()
  await page.getByRole('button', { name: 'Browse cards' }).click()
  await page.getByRole('button', { name: 'Add Charmander, Set sv05 001 to the deck' }).click()
  await expect(page.getByTestId('deck-count')).toHaveText('4 of 60 cards')
  await page.getByRole('button', { name: 'Board', exact: true }).click()
  await useList.click()
  await expect(useList).toBeHidden()
  await expect(you.getByLabel('Prizes')).toHaveValue('2')

  // Everything fits in the smallest window.
  await setSize(900, 600)
  for (const name of ['.board', '.board-column']) {
    const tooWide = () =>
      page.locator(name).evaluate((element) => element.scrollWidth - element.clientWidth)
    await expect.poll(tooWide).toBeLessThanOrEqual(0)
  }
  const benched = opponent.getByRole('article', { name: 'Opponent’s Bench 1' })
  await benched.getByRole('button', { name: /^Charmander/ }).click()
  await page.getByLabel('Damage on it').fill('120')
  await expect(benched.getByTestId('taken')).toHaveText('120')
  const outside = await benched.evaluate((tile) => {
    const { right } = tile.getBoundingClientRect()
    return [...tile.querySelectorAll('button')].filter(
      (button) => button.getBoundingClientRect().right > right,
    ).length
  })
  expect(outside).toBe(0)

  // A new board asks first, because the changes are not saved.
  const newBoard = page.getByRole('button', { name: 'New board' })
  await newBoard.click()
  await page.getByRole('button', { name: 'Keep' }).click()
  await expect(damage).toHaveText('170?')
  await newBoard.click()
  await page.getByRole('button', { name: 'Discard them' }).click()
  await expect(own).toContainText('There is no Active Pokémon.')
  await expect(page.getByTestId('board-name')).toHaveText('')
})

test('saves boards, and asks before changes are lost', async () => {
  let { page, you } = await openBoard()
  const boardName = () => page.getByTestId('board-name')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const list = () => page.getByRole('list', { name: 'Saved boards' })
  const item = (name: string) => list().getByRole('listitem', { name, exact: true })
  const active = () => page.getByRole('article', { name: 'Your Active Pokémon' })
  await placeOther(page, 'Choose Your Active Pokémon', 'charma', 'Charmander')
  await expect(boardName()).toHaveText('Not saved')

  // A name that could not be saved stays.
  await breakActions('boards:create')
  await button('Save').click()
  await page.getByLabel('Board name').fill('Opening')
  await button('Save board').click()
  await expect(page.getByRole('alert')).toContainText('disk full')
  await expect(page.getByLabel('Board name')).toHaveValue('Opening')
  await app?.close()

  page = await launch()
  await button('Board').click()
  you = page.getByRole('region', { name: 'You', exact: true })
  await you.getByLabel('You', { exact: true }).selectOption('Zappy')
  await placeOther(page, 'Choose Your Active Pokémon', 'charma', 'Charmander')
  await button('Save').click()
  await page.getByLabel('Board name').fill('Opening')
  await page.keyboard.press('Enter')
  await expect(boardName()).toHaveText('Opening')

  // Undo returns to what is saved.
  const more = page.getByRole('button', { name: /^10 more damage on Charmander/ })
  await more.click()
  await expect(boardName()).toHaveText('Opening · Not saved')
  await button('Undo').click()
  await expect(boardName()).toHaveText('Opening')

  // Another name leaves the first board as it was.
  await more.click()
  await button('Save as new').click()
  await page.getByLabel('Board name').fill('Later')
  await page.keyboard.press('Enter')
  await expect(boardName()).toHaveText('Later')
  await more.click()
  await button('Save').click()
  await expect(boardName()).toHaveText('Later')

  // Opening asks only when something would be lost.
  await more.click()
  await button('Saved boards').click()
  await expect(list().getByRole('listitem')).toHaveCount(2)
  await expect(item('Later')).toContainText('Open now')
  await item('Opening').getByRole('button', { name: 'Open' }).click()
  await expect(item('Opening')).toContainText('changes that are not saved')
  await expect(item('Opening').getByRole('button', { name: 'Keep' })).toBeFocused()
  // Escape answers the question before it closes the list.
  await page.keyboard.press('Escape')
  await expect(item('Opening')).not.toContainText('changes that are not saved')
  await expect(active().getByTestId('taken')).toHaveText('30')
  await item('Opening').getByRole('button', { name: 'Open' }).click()
  await item('Opening').getByRole('button', { name: 'Discard them' }).click()
  await expect(boardName()).toHaveText('Opening')
  await expect(active().getByTestId('taken')).toHaveText('0')
  await expect(list()).toBeHidden()
  await expect(button('Undo')).toHaveAttribute('aria-disabled', 'true')
  await button('Saved boards').click()
  await item('Later').getByRole('button', { name: 'Open' }).click()
  await expect(active().getByTestId('taken')).toHaveText('20')

  // The open board follows its new name, and stays on screen when it is deleted.
  await button('Saved boards').click()
  await item('Later').getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('New name of the board').fill('Endgame')
  await page.keyboard.press('Enter')
  await expect(boardName()).toHaveText('Endgame')
  await item('Endgame').getByRole('button', { name: 'Copy' }).click()
  await expect(item('Endgame (copy)')).toBeVisible()
  await item('Endgame').getByRole('button', { name: 'Delete' }).click()
  await item('Endgame').getByRole('button', { name: 'Yes, delete' }).click()
  await expect(item('Endgame')).toHaveCount(0)
  await expect(boardName()).toHaveText('Not saved')
  await expect(active().getByTestId('taken')).toHaveText('20')

  // Everything fits in the smallest window, also with the list open.
  await setSize(900, 600)
  for (const name of ['.board', '.board-column']) {
    const tooWide = () =>
      page.locator(name).evaluate((element) => element.scrollWidth - element.clientWidth)
    await expect.poll(tooWide).toBeLessThanOrEqual(0)
  }

  // A board keeps its copy of a deck that was deleted.
  await button('Decks').click()
  const deck = page.getByRole('listitem', { name: 'Zappy', exact: true })
  await deck.getByRole('button', { name: 'Delete' }).click()
  await deck.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(deck).toHaveCount(0)
  await app?.close()

  page = await launch()
  await button('Board').click()
  await button('Saved boards').click()
  await item('Endgame (copy)').getByRole('button', { name: 'Open' }).click()
  await expect(active()).toContainText('Charmander')
  await expect(active().getByTestId('taken')).toHaveText('20')
  you = page.getByRole('region', { name: 'You', exact: true })
  await expect(you.getByLabel('You', { exact: true }).locator('option:checked')).toHaveText('Zappy')
  await you.getByRole('button', { name: 'Energy', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Found Energy card' })).toContainText(
    'Basic Fire Energy',
  )
})

test('keeps the board when it cannot be saved or another one opened', async () => {
  const { page, you } = await openBoard()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const boardName = page.getByTestId('board-name')
  const taken = you.getByRole('article', { name: 'Your Active Pokémon' }).getByTestId('taken')
  // A click on Energy needs an Active Pokémon, and the list says so.
  await you.getByRole('button', { name: 'Energy', exact: true }).click()
  await expect(page.getByText('once there is one')).toBeVisible()
  await placeOther(page, 'Choose Your Active Pokémon', 'charma', 'Charmander')
  await button('Save').click()
  await page.getByLabel('Board name').fill('Opening')
  await page.keyboard.press('Enter')
  await expect(boardName).toHaveText('Opening')
  await page.getByRole('button', { name: /^10 more damage on Charmander/ }).click()

  await breakActions('boards:save', 'boards:get')
  await button('Save').click()
  await expect(page.getByRole('alert')).toContainText('The board could not be saved.')
  await expect(boardName).toHaveText('Opening · Not saved')
  await button('Saved boards').click()
  const saved = page.getByRole('region', { name: 'Saved boards' })
  await saved.getByRole('button', { name: 'Open', exact: true }).click()
  await saved.getByRole('button', { name: 'Discard them' }).click()
  await expect(saved.getByRole('alert')).toContainText('disk full')
  await expect(boardName).toHaveText('Opening · Not saved')
  await expect(taken).toHaveText('10')
})

test('does not take a new deck for the deleted deck of the board', async () => {
  const { page, you } = await openBoard()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const [first] = await page.evaluate(() => window.api.listDecks())
  await button('Decks').click()
  const deck = page.getByRole('listitem', { name: 'Zappy', exact: true })
  await deck.getByRole('button', { name: 'Delete' }).click()
  await deck.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(deck).toHaveCount(0)
  // The new deck gets the same id.
  const id = await page.evaluate(async () => {
    const id = await window.api.createDeck('Other')
    await window.api.changeDeckCard(id, 'sv05-003', 1)
    return id
  })
  expect(id).toBe(first!.id)

  await button('Board').click()
  const choice = you.getByLabel('You', { exact: true })
  await expect(choice.getByRole('option', { name: 'Other' })).toHaveCount(1)
  await expect(choice.locator('option:checked')).toHaveText('Zappy')
  await expect(button('Use the changed list')).toHaveCount(0)
  await choice.selectOption('Other')
  await expect(choice.locator('option:checked')).toHaveText('Other')
})

test('drags on the board, applies damage and swaps the sides', async () => {
  const { page, you, opponent } = await openBoard()
  await placeOther(page, 'Choose Your Active Pokémon', 'charma', 'Charmander')
  await placeOther(page, 'Add a Pokémon to Your Bench', 'charmel', 'Charmeleon')
  await placeOther(page, 'Choose Opponent’s Active Pokémon', 'tang', 'Tangela')
  const active = you.getByRole('article', { name: 'Your Active Pokémon' })
  const benched = you.getByRole('article', { name: 'Your Bench 1' })
  const theirs = opponent.getByRole('article', { name: 'Opponent’s Active Pokémon' })

  // In both directions, but never to the other player.
  await benched.dragTo(active)
  await expect(active).toContainText('Charmeleon')
  await expect(benched).toContainText('Charmander')
  await active.dragTo(benched)
  await expect(active).toContainText('Charmander')
  await benched.dragTo(theirs)
  await expect(theirs).toContainText('Tangela')
  await expect(benched).toContainText('Charmeleon')
  // To an empty place, and back.
  await active.dragTo(you.getByRole('button', { name: 'Add a Pokémon to Your Bench' }).last())
  await expect(you.getByRole('article', { name: 'Your Bench 2' })).toContainText('Charmander')
  await you
    .getByRole('article', { name: 'Your Bench 2' })
    .dragTo(you.getByRole('button', { name: 'Choose Your Active Pokémon' }))
  await expect(active).toContainText('Charmander')

  // Energy from the list of the side. Dragging leaves the list as it is.
  await you.getByRole('button', { name: 'Energy', exact: true }).click()
  const energy = page
    .getByRole('list', { name: 'Found Energy card' })
    .getByRole('button', { name: /^Basic Fire Energy/ })
  const fire = (tile: typeof active) => tile.getByRole('img', { name: 'Fire' })
  await energy.dragTo(benched)
  await expect(fire(benched)).toHaveCount(1)
  // The symbol is round.
  const symbol = (await fire(benched).boundingBox())!
  expect(Math.abs(symbol.width - symbol.height)).toBeLessThan(1)
  await energy.dragTo(theirs)
  await energy.dragTo(active)
  await expect(fire(active)).toHaveCount(1)
  await expect(fire(theirs)).toHaveCount(0)
  await energy.click()
  await expect(fire(active)).toHaveCount(2)
  // Also from the details of a Pokémon.
  await active.getByRole('button', { name: 'Charmander' }).first().click()
  await page.getByRole('button', { name: 'Attach Energy' }).click()
  await energy.dragTo(benched)
  await expect(fire(benched)).toHaveCount(2)

  // A double click applies the damage once, and one Undo takes it back.
  const own = page.getByRole('region', { name: 'Attacks of your Active Pokémon' })
  await own.getByRole('button', { name: 'Apply 90 damage of Ember' }).dblclick()
  await expect(theirs.getByTestId('taken')).toHaveText('90')
  await expect(own.getByRole('article', { name: 'Ember' })).toContainText('30 of 120 HP left')
  await expect(fire(active)).toHaveCount(2)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(theirs.getByTestId('taken')).toHaveText('0')

  await page.getByRole('button', { name: 'Swap sides' }).click()
  await expect(active).toContainText('Tangela')
  await expect(theirs).toContainText('Charmander')
  await expect(fire(theirs)).toHaveCount(2)
  await expect(opponent.getByLabel('Opponent', { exact: true })).toHaveValue(/^deck /)
  await expect(you.getByLabel('You', { exact: true })).toHaveValue('')
  await expect(
    page.getByRole('group', { name: 'Turn' }).getByRole('button', { name: 'Opponent' }),
  ).toHaveAttribute('aria-pressed', 'true')
})

test('puts both decks of a matchup on the board', async () => {
  const page = await openNewMatchup()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const toBoard = button('Put both decks on the board')
  await expect(page.getByText('Once both decks have cards')).toBeVisible()
  await button('Browse cards').click()
  await button('Add Pikachu, Set sv05 190 to the deck').click()
  await button('Matchups').click()
  await expect(toBoard).toHaveCount(0)
  await button('Paste a list').click()
  const importer = page.getByRole('region', { name: 'Card list of the opposing deck' })
  await importer.getByRole('textbox').fill('4 Pikachu TEF 190')
  await importer.getByRole('button', { name: 'Preview' }).click()
  await importer.getByRole('button', { name: 'Save card list' }).click()

  // The cards on the board stay.
  await button('Board').click()
  await placeOther(page, 'Choose Your Active Pokémon', 'pika', 'Pikachu Set sv05 190')
  await button('Matchups').click()
  await toBoard.click()
  const chosen = (side: string) =>
    page
      .getByRole('region', { name: side, exact: true })
      .getByLabel(side, { exact: true })
      .locator('option:checked')
  await expect(chosen('You')).toHaveText('Zappy')
  await expect(chosen('Opponent')).toHaveText('Dragapult')
  await expect(page.getByRole('article', { name: 'Your Active Pokémon' })).toContainText('Pikachu')
  await button('Save').click()
  await expect(page.getByLabel('Board name')).toHaveValue('Zappy against Dragapult')
  // One step for Undo.
  await button('Undo').click()
  await expect(chosen('You')).toHaveText('No deck')
  await expect(chosen('Opponent')).toHaveText('No deck')
})

test('shows no damage while the cards of the board cannot be read', async () => {
  const { page } = await openBoard()
  await placeOther(page, 'Choose Your Active Pokémon', 'charma', 'Charmander')
  const attacks = page.getByRole('region', { name: 'Attacks of your Active Pokémon' })
  await expect(attacks).toBeVisible()
  await breakActions('cards:get-several')
  await placeOther(page, 'Choose Opponent’s Active Pokémon', 'tang', 'Tangela')
  await expect(page.getByRole('alert')).toContainText('disk full')
  await expect(attacks).toBeHidden()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('forgets that a deck of the board could not be read when it can be read again', async () => {
  const { page, you } = await openBoard()
  const comeBack = async () => {
    await page.getByRole('button', { name: 'Browse cards' }).click()
    await page.getByRole('button', { name: 'Board', exact: true }).click()
  }
  await breakActions('decks:get')
  await comeBack()
  await expect(you.getByRole('alert')).toContainText('disk full')
  const [saved] = await page.evaluate(() => window.api.listDecks())
  await app!.evaluate(
    ({ ipcMain }, deck) => {
      ipcMain.removeHandler('decks:get')
      ipcMain.handle('decks:get', () => deck)
    },
    { ...saved!, cards: [] },
  )
  await comeBack()
  await expect(you.getByRole('button', { name: 'Use the changed list' })).toBeVisible()
  await expect(you.getByRole('alert')).toHaveCount(0)
})
