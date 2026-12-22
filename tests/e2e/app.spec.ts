import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'

// Set DECK_BUILDER_EXE to test a packaged build instead of the files in out/.
const executablePath = process.env['DECK_BUILDER_EXE']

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
    env: { ...env, DECK_BUILDER_DATA: folder },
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

/** Replaces the internet inside the app. Without `cards`, there is no connection. */
async function fakeInternet(
  cards?: { localId: string; name: string; hp: number; regulationMark: string }[],
) {
  await app!.evaluate((_electron, cards) => {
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
      if (url.includes('/sets/')) {
        const id = url.slice(-4)
        return Response.json({ id, name: `Set ${id}`, releaseDate: '2024-03-22' })
      }
      if (url.endsWith('/sv5.json') || url.endsWith('/me1.json')) {
        return Response.json([{ name: 'Other', supertype: 'Trainer', number: '999' }])
      }
      if (url.endsWith('/graphql'))
        return Response.json({
          data: {
            cards: [
              ...cards.map((card) => ({
                ...card,
                id: `sv05-${card.localId}`,
                category: 'Pokemon',
                stage: 'Basic',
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
  }, cards)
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

  const check = async () => {
    await page.getByLabel('Card name').fill('pika')
    await page.getByRole('button', { name: 'Check' }).click()
    await expect(page.getByTestId('sv05-101')).toContainText('Not legal')
    await expect(page.getByTestId('sv05-101')).toContainText('Regulation mark G is not legal')
    await expect(page.getByTestId('sv05-190')).toContainText('Regulation mark H is legal')
    for (const id of ['sv05-101', 'sv05-190']) {
      const picture = page.getByTestId(id).locator('img')
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
    }
  }
  // Pictures that fail without a connection are tried again by the next search.
  await fakeInternet()
  await page.getByLabel('Card name').fill('pika')
  await page.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByText('No picture available')).toHaveCount(2, { timeout: 15_000 })
  await fakeInternet(PIKACHU)
  await check()
  await app?.close()

  page = await launch()
  await fakeInternet()
  await expect(page.getByTestId('card-count')).toContainText('3 cards')
  await check()
  await page.getByRole('button', { name: 'Update cards' }).click()
  await expect(page.getByRole('alert')).toContainText('Check your internet connection', {
    timeout: 15_000,
  })
  await expect(page.getByRole('alert')).toContainText('Your existing cards are unchanged.')
  await check()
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
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1)
})
