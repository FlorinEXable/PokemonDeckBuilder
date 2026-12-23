import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findAttacks } from '../../src/core/board/attacks'
import { readAttack } from '../../src/core/board/attackTexts'
import { readText, type TextKind } from '../../src/core/board/effects'
import {
  addPokemon,
  addToPile,
  attach,
  NEW_BOARD,
  setAttackEntry,
  setStadium,
  setTarget,
} from '../../src/core/board/state'
import { formatDeckText, matchDeckText } from '../../src/core/deckText'
import { createLegalityChecker } from '../../src/core/legality'
import { EMPTY_QUERY } from '../../src/shared/browse'
import { VARIANTS } from '../../src/shared/collection'
import { createCardBrowser } from '../../src/main/cards/browse'
import { downloadCards, type CardDownload } from '../../src/main/cards/download'
import { createImageStore } from '../../src/main/cards/images'
import { mapLimited } from '../../src/main/cards/http'
import { getCardPrices } from '../../src/main/cards/tcgdex'
import { createCardUpdater } from '../../src/main/cards/update'
import { getImageCard, getLegalityData } from '../../src/main/db/cardQueries'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import { getFormat } from '../../src/main/formats'
import { LIVE_DECKS, UMBREON_LIMITLESS } from '../samples/liveDecks'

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
  const result = await createCardUpdater(databases.cards, undefined, async () => download).run()
  if (result.status !== 'done') throw new Error(JSON.stringify(result))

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

/** Wording that changes damage, to check the reader in effects.ts without its own rules. */
const CHANGES_DAMAGE =
  /[+-]\d+ HP|(?<!heal )\b\d+ (?:more|less) damage(?! counters?\b)|prevent (?:all|that) damage|not Knocked Out|(?:have|has|lose) (?:no|all|any) (?:Abilit|Weakness)|Weakness .*\bnow\b/
/** Cards with such wording that were read by hand, and change nothing. Salvatore searches for a card without Abilities. */
const REVIEWED = ['Salvatore']

/** The same for the text of an attack, in one sentence. */
const CHANGES_ATTACK =
  /\bthis attack\b|\b(?:more|less) damage\b|damage (?:to|counters? on)|Knocked? Out|affected by/i
/** Read by hand: about the own Pokémon, a later turn, Prize cards or a Special Condition. */
const NOT_THIS_DAMAGE =
  /damage to itself|to (?:1|each) of your (?!opponent)|damage counters on this Pokémon\.$|next turn\b|^During Pokémon Checkup|^If your opponent's Pokémon is Knocked Out by damage from this attack|you win this game|affected by that Special Condition/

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

  it('decides Standard legality for each printing', () => {
    const { cards, sets } = getLegalityData(databases.cards)
    const check = createLegalityChecker(getFormat('standard'), '2026-12-22', cards, sets)
    const status = (id: string) => check(cards.find((card) => card.id === id)!)
    expect(status('svp-085').status).toBe('not-legal')
    // The same card as SVP 225 (I) and MEP 093 (J).
    expect(status('svp-101')).toMatchObject({
      status: 'legal',
      reason: expect.stringContaining('reprint'),
    })
    expect(status('svp-190').status).toBe('legal')
    expect(status('sv01-191')).toMatchObject({
      status: 'legal',
      reason: expect.stringContaining('reprint'),
    })
    expect(status('sve-001').status).toBe('legal')
    expect(status('30th-c-001').status).toBe('not-legal')
    // Potion and Basic Grass Energy from My First Battle.
    expect(status('mfb-33').status).toBe('not-legal')
    expect(status('mfb-8').status).toBe('not-legal')
  })

  it('finds the cards of real Live exports, and every card after an export', () => {
    const browser = createCardBrowser(
      databases.cards,
      () => getFormat('standard'),
      () => '2026-12-22',
    )
    const printings = browser.listPrintings()
    const unsure = [...Object.values(LIVE_DECKS), UMBREON_LIMITLESS].flatMap((text) =>
      matchDeckText(text, printings).lines.filter(({ status }) => status !== 'matched'),
    )
    // The app has no Sword & Shield sets.
    expect(unsure.map(({ text, status }) => [text, status])).toEqual([
      ['1 Air Balloon SSH 156', 'check'],
      ['1 Ultra Ball CRZ 146', 'check'],
    ])

    const all = browser.listForDeck(printings.map(({ id }) => id))
    const { text } = formatDeckText(
      all.map((card) => ({ ...card, count: 1, missing: false })),
      printings,
    )
    const { lines, notices } = matchDeckText(text, printings)
    expect(notices).toEqual([])
    expect(lines.filter(({ status }) => status !== 'matched')).toEqual([])
    expect(lines.map(({ cardId }) => cardId).sort()).toEqual(all.map(({ id }) => id).sort())
  })

  it('shows each card once, quickly', () => {
    const browser = createCardBrowser(
      databases.cards,
      () => getFormat('standard'),
      () => '2026-12-23',
    )
    const twilight = { ...EMPTY_QUERY, sets: ['sv06'], kinds: ['Pokemon'], tags: ['ex'] }
    const { cards, matching } = browser.searchGroups(twilight)
    expect([cards.length, matching]).toEqual([14, 37])
    // Its newest printing is an Ultra Rare.
    const energySwitch = browser.searchGroups({ ...EMPTY_QUERY, text: 'Energy Switch' })
    expect(energySwitch.cards.map(({ rarity }) => rarity)).toEqual(['Common'])

    // The first search prepares every card. The others take the median, to ignore a busy moment.
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now()
      browser.searchGroups(EMPTY_QUERY)
      return performance.now() - start
    }).sort((a, b) => a - b)
    const all = browser.searchGroups(EMPTY_QUERY)
    console.log(
      `${all.cards.length} cards, ${all.matching} printings, in ${times[4]!.toFixed(0)} ms`,
    )
    expect(times[4]).toBeLessThan(100)
  })

  it('recognises the texts of cards in play, or marks the damage as incomplete', () => {
    const current = download.cards.filter(({ mark }) => ['H', 'I', 'J'].includes(mark ?? ''))
    const cards = new Map(download.cards.map((card) => [card.id, card]))
    const plain = current.find(
      ({ attacks, abilities, tags }) =>
        attacks[0]?.damage &&
        !attacks[0].damageSymbol &&
        !attacks[0].effect &&
        !abilities.length &&
        !tags.length,
    )!
    const ref = ({ id, name }: { id: string; name: string }) => ({
      id,
      name,
      kind: '',
      setName: '',
      number: '',
    })
    const duel = addPokemon(
      addPokemon(NEW_BOARD, 'you', 'active', ref(plain)),
      'opponent',
      'active',
      ref(plain),
    )
    const unread = new Map<string, string>()
    const suspects = new Set<string>()
    const texts = new Set<string>()
    for (const card of download.cards) {
      const { category, trainerType } = card
      if (category === 'Energy' && card.energyType === 'Basic') continue
      const kind: TextKind =
        category === 'Energy'
          ? 'energy'
          : trainerType === 'Tool'
            ? 'tool'
            : trainerType === 'Stadium'
              ? 'stadium'
              : 'played'
      const board =
        category === 'Pokemon'
          ? addPokemon(duel, 'you', 'bench', ref(card))
          : kind === 'energy' || kind === 'tool'
            ? attach(duel, 1, kind === 'tool' ? 'tools' : 'energy', ref(card))
            : kind === 'stadium'
              ? setStadium(duel, ref(card))
              : addToPile(duel, 'you', 'played', ref(card))
      const read = [
        ...card.abilities.map(({ effect }) => ({ text: effect ?? '', kind: 'ability' as const })),
        ...(card.effect && category !== 'Pokemon' ? [{ text: card.effect, kind }] : []),
      ].map(({ text, kind }) => ({ text, ...readText(text, kind) }))
      for (const { text, effects, rest } of read) {
        const harmless = rest === null && !effects.length
        if (harmless && CHANGES_DAMAGE.test(text) && !REVIEWED.includes(card.name)) {
          suspects.add(`${card.name}: ${text}`)
        }
      }
      const parts = read.filter(({ rest }) => rest !== null)
      const { notCounted } = findAttacks(board, 'you', cards).attacks[0]!
      if (parts.length) expect([card.id, notCounted > 0]).toEqual([card.id, true])
      if (!current.includes(card)) continue
      for (const { effect } of [...card.abilities, card]) if (effect) texts.add(effect)
      for (const { rest } of parts) unread.set(rest!, card.name)
    }
    console.log(`${texts.size - unread.size} of ${texts.size} texts in play are recognised. Not:`)
    for (const [text, name] of unread) console.log(`  ${name}: ${text}`)
    expect(unread.size).toBeLessThan(texts.size * 0.05)
    // The reader says that these never change damage, but their wording says otherwise.
    expect([...suspects]).toEqual([])
  })

  it('recognises the texts of attacks, or marks the damage as incomplete', () => {
    const cards = new Map(download.cards.map((card) => [card.id, card]))
    const ref = ({ id, name }: { id: string; name: string }) => ({
      id,
      name,
      kind: '',
      setName: '',
      number: '',
    })
    const plain = download.cards.find(
      ({ category, hp, abilities, tags, attacks }) =>
        category === 'Pokemon' && hp && !abilities.length && !tags.length && attacks.length,
    )!
    const targets = addPokemon(
      addPokemon(NEW_BOARD, 'opponent', 'active', ref(plain)),
      'opponent',
      'bench',
      ref(plain),
    )
    const texts = new Set<string>()
    const unread = new Map<string, string>()
    const suspects = new Set<string>()
    const wrong = new Set<string>()
    for (const card of download.cards) {
      if (!card.attacks.length || card.category !== 'Pokemon') continue
      const isCurrent = ['H', 'I', 'J'].includes(card.mark ?? '')
      const active = addPokemon(targets, 'you', 'active', ref(card))
      for (const board of [active, setTarget(active, 'you', 2)]) {
        for (const result of findAttacks(board, 'you', cards).attacks) {
          const { attack, rest, notCounted, outcome, highest, key } = result
          const name = `${card.id} ${attack.name}`
          if (rest !== null && notCounted === 0) wrong.add(`${name}: not marked`)
          // Printed damage such as "30+" needs something that counts.
          if (attack.damageSymbol && rest === null && !readAttack(attack).parts.length) {
            wrong.add(`${name}: nothing is counted`)
          }
          if (highest && outcome.known && !highest.knocksOut && highest.total <= outcome.total) {
            wrong.add(`${name}: the highest damage is not higher`)
          }
          if (rest === null) continue
          const entered = findAttacks(setAttackEntry(board, key, { complete: true }), 'you', cards)
          const { notCounted: left } = entered.attacks.find((other) => other.key === key)!
          if (left >= notCounted) wrong.add(`${name}: still marked`)
        }
      }
      for (const attack of card.attacks) {
        const { effect } = attack
        if (!effect) continue
        const { rest } = readAttack(attack)
        if (isCurrent) texts.add(effect)
        if (isCurrent && rest !== null) unread.set(effect, `${card.name}: ${rest}`)
        for (const sentence of effect.replaceAll('’', "'").split(/(?<=\.) (?=[A-Z])/)) {
          const alone = readAttack({
            ...attack,
            damage: null,
            damageSymbol: null,
            effect: sentence,
          })
          const harmless = alone.rest === null && !alone.parts.length
          if (harmless && CHANGES_ATTACK.test(sentence) && !NOT_THIS_DAMAGE.test(sentence)) {
            suspects.add(`${card.name}: ${sentence}`)
          }
        }
      }
    }
    console.log(
      `${texts.size - unread.size} of ${texts.size} texts of attacks are recognised. Not:`,
    )
    for (const text of unread.values()) console.log(`  ${text}`)
    expect(unread.size).toBeLessThan(texts.size * 0.05)
    expect([...wrong]).toEqual([])
    // The reader says that these sentences change nothing, but their wording says otherwise.
    expect([...suspects]).toEqual([])
  })

  it('knows the variants of every card', () => {
    expect(value('SELECT COUNT(*) FROM cards WHERE id NOT IN (SELECT card_id FROM variants)')).toBe(
      0,
    )
    // Another one needs a label, and a decision on how the collection counts it.
    const found = databases.cards.prepare('SELECT DISTINCT variant FROM variants').all()
    expect(found.map(({ variant }) => variant).sort()).toEqual([...VARIANTS].sort())
  })

  it('gets prices per variant and special foil, for a sample of the cards', async () => {
    // All cards would take over a minute, and the source is free. So a few of every set.
    const sample = databases.cards
      .prepare(
        `SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY set_id ORDER BY id) AS place
                         FROM cards) WHERE place <= 5`,
      )
      .all()
      .map(({ id }) => String(id))
    const all = await mapLimited(sample, 6, (id) => getCardPrices(id, {}))
    const known = all.filter((versions) => versions.some(({ price }) => price !== null))
    console.log(`${known.length} of ${sample.length} sampled cards have a price`)
    expect(known.length).toBeGreaterThan(sample.length * 0.9)

    const pricesOf = async (id: string) =>
      Object.fromEntries(
        (await getCardPrices(id, {})).map(({ variant, foil, price }) => [
          `${variant} ${foil}`.trim(),
          price?.cents,
        ]),
      )
    const exeggcute = await pricesOf('sv08.5-001')
    expect(Object.keys(exeggcute).sort()).toEqual([
      'normal',
      'reverse',
      'reverse masterball',
      'reverse pokeball',
    ])
    expect(exeggcute['reverse masterball']).toBeGreaterThan(exeggcute['reverse']!)
    // Scarlet & Violet has prices only for the whole card.
    expect(await pricesOf('sv01-021')).toEqual({
      normal: expect.any(Number),
      reverse: expect.any(Number),
    })
  }, 60_000)

  it('finds no changes in a second download', async () => {
    const result = await createCardUpdater(databases.cards).run()
    expect(result).toMatchObject({
      status: 'done',
      summary: { first: false, added: 0, changed: 0, removed: 0 },
    })
  }, 120_000)

  it('gets pictures from both sources, and recognises the card back', async () => {
    const images = createImageStore(join(folder, 'images'), (id) =>
      getImageCard(databases.cards, id),
    )
    expect((await images.get('sv05-022'))?.type).toBe('image/webp')
    expect((await images.get('svp-085'))?.type).toBe('image/png')
    // The fallback has no picture of this one.
    expect(await images.get('mep-Museum')).toBeNull()
  }, 60_000)

  it('finds cards by text without accents', () => {
    const search = `SELECT COUNT(*) FROM card_search WHERE card_search MATCH 'name:poke'`
    expect(value(search)).toBeGreaterThan(0)
  })
})
