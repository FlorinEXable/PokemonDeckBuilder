import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { downloadCards, type CardDownload } from '../../src/main/cards/download'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'

/** Uses the real sources, so it needs the internet and may fail when their data changes. */

let folder: string
let databases: Databases
let download: CardDownload

const rows = (sql: string) => databases.cards.prepare(sql).all()
const value = (sql: string) => Object.values(databases.cards.prepare(sql).get() ?? {})[0]

beforeAll(async () => {
  download = await downloadCards()
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-live-'))
  databases = openDatabases(folder)
  saveCards(databases.cards, download)

  console.log(`${download.sets.length} sets, ${download.cards.length} cards`)
  console.log('By mark:', rows('SELECT mark, COUNT(*) AS n FROM cards GROUP BY mark'))
  console.log('By tag:', rows('SELECT tag, COUNT(*) AS n FROM card_tags GROUP BY tag'))
  console.log('Completed fields:', download.filled)
  console.log(`${download.issues.length} things to look at:`)
  for (const issue of download.issues) {
    console.log(`  ${issue.kind} ${issue.subject}: ${issue.message}`)
  }
}, 120_000)

afterAll(() => {
  databases?.close()
  if (folder) rmSync(folder, { recursive: true, force: true })
})

describe('the real card download', () => {
  it('has at least the H, I and J cards that existed in December 2026', () => {
    expect(value(`SELECT COUNT(*) FROM cards WHERE mark IN ('H', 'I', 'J')`)).toBeGreaterThan(3_350)
  })

  it('has every Basic Energy and no Pocket cards', () => {
    const energy = `FROM cards WHERE energy_type = 'Basic' AND set_id IN ('sve', 'mee')`
    expect(value(`SELECT COUNT(DISTINCT name) ${energy}`)).toBe(8)
    expect(value(`SELECT COUNT(*) ${energy}`)).toBe(40)
    expect(rows('SELECT DISTINCT series_id AS id FROM sets ORDER BY id')).toEqual([
      { id: 'me' },
      { id: 'sv' },
    ])
  })

  it('never takes Special Energy for Basic Energy', () => {
    expect(
      value(`SELECT COUNT(*) FROM cards WHERE energy_type = 'Basic' AND mark IN ('H', 'I', 'J')`),
    ).toBe(0)
  })

  it('has the marks the legality rules depend on', () => {
    const mark = (id: string) => value(`SELECT mark FROM cards WHERE id = '${id}'`)
    expect(mark('svp-101')).toBe('G')
    expect(mark('svp-190')).toBe('H')
    expect(mark('svp-085')).toBe('G')
  })

  it('completes tags, stages and evolutions', () => {
    const tagged = `SELECT card_id FROM card_tags WHERE tag =`
    expect(value(`SELECT COUNT(*) FROM cards WHERE id IN (${tagged} 'Ancient')`)).toBeGreaterThan(
      70,
    )
    expect(value(`SELECT stage FROM cards WHERE id = 'me06-047'`)).toBe('Stage 1')
    expect(
      value(`SELECT COUNT(*) FROM cards
             WHERE stage LIKE 'Stage %' AND evolves_from IS NULL AND mark IN ('H', 'I', 'J')`),
    ).toBe(0)
  })

  it('finds cards by text without accents', () => {
    const search = `SELECT COUNT(*) FROM card_search WHERE card_search MATCH 'name:poke'`
    expect(value(search)).toBeGreaterThan(0)
  })
})
