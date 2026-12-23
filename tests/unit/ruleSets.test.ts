import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBanlistReader } from '../../src/core/banlist'
import { createCardBrowser } from '../../src/main/cards/browse'
import { saveCards } from '../../src/main/db/cards'
import { openDatabases, type Databases } from '../../src/main/db/databases'
import {
  chooseRuleSet,
  createRuleSet,
  deleteRuleSet,
  listRuleSets,
  updateRuleSet,
} from '../../src/main/db/ruleSets'
import { createFormatRules } from '../../src/main/formatRules'
import { getFormat } from '../../src/main/formats'
import { createRuleSets } from '../../src/main/ruleSets'
import type { UpdateSummary } from '../../src/shared/api'
import type { Card } from '../../src/shared/cards'

describe('reading a banlist', () => {
  const card = (id: string, name: string, ...moves: string[]) => ({ id, name, moves })
  const { read } = createBanlistReader([
    card('a1', 'Banette', 'Cursed Words', 'Spooky Shot'),
    card('a2', 'Banette', "Hide 'n' Sneak", 'Puppet Pull'),
    card('a3', 'Banette', "Hide 'n' Sneak", 'Puppet Pull'),
    card('b1', "Team Rocket's Mewtwo ex", 'Erasure Ball'),
    card('b2', 'Mewtwo', 'Psydrive'),
    card('c1', 'Mega Greninja ex', 'Ninja Spinner'),
    card('c2', 'Greninja ex', 'Shinobi Blade'),
    card('d1', "Lillie's Clefairy ex", 'Fairy Zone'),
    card('e1', 'Pokémon Catcher'),
  ])
  const banned = (text: string) =>
    read(text).map(({ cards }) => cards.flatMap(({ ids }) => ids).join())
  const suggested = (text: string) => read(text).map(({ suggestions }) => suggestions)

  it('bans every card with the name, but no longer names', () => {
    expect(banned('Banette\nMewtwo')).toEqual(['a1,a2,a3', 'b2'])
  })

  it('bans only the card with the Ability or attack in brackets', () => {
    expect(banned('Banette (Hide n’ Sneak)\nbanette (spooky shot)')).toEqual(['a2,a3', 'a1'])
    expect(read('Banette')[0]!.cards.map(({ only }) => only)).toEqual([
      'Banette (Cursed Words)',
      "Banette (Hide 'n' Sneak)",
    ])
  })

  it('ignores bullets, numbers, titles, empty lines, accents and kinds of apostrophes', () => {
    const text = 'BANNED POKÉMON CARDS\r\n\r\n* Lillie’s Clefairy ex\r\n2. pokemon catcher \n- '
    expect(banned(text)).toEqual(['d1', 'e1'])
  })

  it('reads the cards after a title on the same line', () => {
    const text =
      'Banned: Mewtwo\n* Banned cards - Mega Greninja ex / Greninja ex\nBan Pokémon Catcher'
    expect(banned(text)).toEqual(['b2', 'c1', 'c2', ''])
    for (const { start, end, text: entry } of read(text)) expect(text.slice(start, end)).toBe(entry)
    expect(suggested('Ban Pokémon Catcher')).toEqual([['Pokémon Catcher']])
    // What cannot be read is shown, not skipped.
    expect(read('Banned: Mewtwo, Banette').map((entry) => entry.text)).toEqual(['Mewtwo, Banette'])
    expect(read('Ban list:\nBANLIST\nBanned Pokémon cards')).toEqual([])
  })

  it('reads several cards on a line, and knows where each one is', () => {
    const text = '* Mewtwo\n* Mega Greninja ex / Greninja ex'
    const entries = read(text)
    expect(banned(text)).toEqual(['b2', 'c1', 'c2'])
    for (const { start, end, text: entry } of entries) expect(text.slice(start, end)).toBe(entry)
  })

  it('suggests names with an owner and names with a typing error, without banning them', () => {
    const text = "Rocket's Mewtwo\nClefairy ex\nBannette\nBannette (Hide n' Sneak)\nCharizard"
    expect(banned(text)).toEqual(['', '', '', '', ''])
    expect(suggested(text)).toEqual([
      ["Team Rocket's Mewtwo ex"],
      ["Lillie's Clefairy ex"],
      ['Banette'],
      ["Banette (Hide n' Sneak)"],
      [],
    ])
  })

  it('suggests the cards of the name when none has the attack', () => {
    expect(banned('Banette (Tackle)')).toEqual([''])
    expect(suggested('Banette (Tackle)')).toEqual([
      ['Banette (Cursed Words)', "Banette (Hide 'n' Sneak)"],
    ])
    // Only one card has this name.
    expect(banned('Mewtwo (TWM 130)')).toEqual([''])
    expect(suggested('Mewtwo (TWM 130)')).toEqual([['Mewtwo']])
  })

  it('tells a card apart from the playable ones with its name', () => {
    const { read } = createBanlistReader([
      card('p1', 'Pikachu', 'Gnaw'),
      card('p2', 'Pikachu', 'Gnaw', 'Spark'),
      card('p3', 'Pikachu', 'Nap'),
    ])
    const only = (...playable: string[]) =>
      read('Pikachu', (id) => playable.includes(id))[0]!.cards.map((found) => found.only)
    expect(only('p1', 'p2', 'p3')).toEqual([null, 'Pikachu (Spark)', 'Pikachu (Nap)'])
    expect(only('p1', 'p3')[0]).toBe('Pikachu (Gnaw)')
  })
})

describe('rule sets', () => {
  const card = (id: string, name: string, hp: number, changes: Partial<Card> = {}): Card => ({
    id,
    setId: 'old',
    number: id.split('-')[1]!,
    name,
    category: 'Pokemon',
    hp,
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
    attacks: [{ name: 'Glide', cost: [], damage: 10, damageSymbol: null, effect: null }],
    abilities: [],
    weaknesses: [],
    resistances: [],
    tags: [],
    variants: [],
    ...changes,
  })
  const SET = {
    id: 'old',
    name: 'Old',
    seriesId: 'sv',
    seriesName: 'S&V',
    liveCode: 'OLD',
    releaseDate: '2024-01-01',
    legalFrom: null,
    logo: null,
    symbol: null,
  }
  const CARDS = [
    card('old-1', 'Latias', 100),
    card('old-2', 'Latias', 100),
    card('old-3', 'Latias ex', 210),
    card('old-4', 'Slowking', 120, { mark: 'G' }),
  ]
  const DATE = '2026-12-23'

  let folder: string
  let databases: Databases

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'deck-builder-rules-'))
    databases = openDatabases(folder)
    saveCards(databases.cards, { sets: [SET], cards: CARDS }, {} as UpdateSummary)
  })
  afterEach(() => {
    databases.close()
    rmSync(folder, { recursive: true, force: true })
  })

  const open = () => {
    const ruleSets = createRuleSets(databases)
    const rules = createFormatRules(
      databases.user,
      getFormat('standard'),
      () => DATE,
      ruleSets.apply,
    )
    const owned = new Set(['old-1'])
    const browser = createCardBrowser(
      databases.cards,
      rules.getFormat,
      () => DATE,
      () => owned,
    )
    const reasons = () =>
      browser.list(CARDS.map(({ id }) => id)).map(({ id, legality }) => [id, legality.reason])
    return { ruleSets, rules, browser, reasons: () => Object.fromEntries(reasons()) as object }
  }

  it('change the legality of cards only while they are in use', () => {
    const { rules, reasons } = open()
    const standard = reasons()
    const id = createRuleSet(databases.user, 'Locals', 'Latias')
    expect(reasons()).toEqual(standard)

    chooseRuleSet(databases.user, id)
    const banned = { 'old-1': 'Banned in Locals', 'old-2': 'Banned in Locals' }
    expect(reasons()).toEqual({ ...standard, ...banned })
    // The Rotation screen is about the official rules.
    expect(rules.describe([]).name).toBe('Standard')
    expect(rules.tryChange({ from: '2027-04-10', marks: ['H'] }).format.name).toBe('Locals')

    updateRuleSet(databases.user, id, 'Locals', 'Latias ex')
    expect(reasons()).toEqual({ ...standard, 'old-3': 'Banned in Locals' })
    chooseRuleSet(databases.user, null)
    expect(reasons()).toEqual(standard)
  })

  it('ban printings that a card update brings later', () => {
    const { browser, reasons } = open()
    chooseRuleSet(databases.user, createRuleSet(databases.user, 'Locals', 'Latias'))
    reasons()
    const cards = [...CARDS, card('old-5', 'Latias', 130)]
    saveCards(databases.cards, { sets: [SET], cards }, {} as UpdateSummary)
    // The same objects as before, because the app keeps them while it runs.
    expect(browser.list(['old-5'])[0]!.legality.reason).toBe('Banned in Locals')
  })

  it('do not change which printings can stand in for each other', () => {
    const { browser } = open()
    chooseRuleSet(databases.user, createRuleSet(databases.user, 'Locals', 'Latias'))
    expect(browser.getCardGroups().refused.size).toBe(0)
  })

  it('are in use one at a time, and return to Standard when deleted', () => {
    const { rules } = open()
    const first = createRuleSet(databases.user, 'First', '')
    const second = createRuleSet(databases.user, 'Second', '')
    chooseRuleSet(databases.user, first)
    chooseRuleSet(databases.user, second)
    expect(listRuleSets(databases.user).map(({ active }) => active)).toEqual([false, true])
    // A choice that fails keeps the last one.
    expect(() => chooseRuleSet(databases.user, 99)).toThrow('no longer exist')
    expect(rules.getFormat().name).toBe('Second')
    deleteRuleSet(databases.user, second)
    expect(rules.getFormat().name).toBe('Standard')
  })

  it('preview says what a list leaves out', () => {
    const { ruleSets, rules, browser } = open()
    const preview = (text: string) =>
      ruleSets.preview(text, browser.checkWith(rules.getOfficial(), DATE))
    const [latias, slowking] = preview('Latias\nSlowking')
    expect(latias).toMatchObject({ exLeft: 'Latias ex', cards: [{ playable: true }] })
    expect(slowking).toMatchObject({ exLeft: null, cards: [{ playable: false }] })
    expect(preview('Latias\nLatias ex')[0]!.exLeft).toBeNull()
  })
})
