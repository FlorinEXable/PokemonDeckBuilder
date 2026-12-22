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

test('saves a value that survives a restart', async () => {
  let page = await launch()
  await expect(page.getByTestId('saved-value')).toHaveText('none yet')
  await page.getByLabel('Test value').fill('Flabébé 100%')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByTestId('saved-value')).toHaveText('Flabébé 100%')
  await app?.close()

  page = await launch()
  await expect(page.getByTestId('saved-value')).toHaveText('Flabébé 100%')
  await page.screenshot({ path: 'test-results/app.png' })
})

test('keeps the interface away from the system', async () => {
  const page = await launch()
  await expect(page.getByTestId('saved-value')).toBeVisible()
  expect(
    await page.evaluate(() => ['require', 'process'].filter((name) => name in window)),
  ).toEqual([])
  await expect(
    page.evaluate(() => window.api.getSetting('unknown' as 'testValue')),
  ).rejects.toThrow()
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1)
})
