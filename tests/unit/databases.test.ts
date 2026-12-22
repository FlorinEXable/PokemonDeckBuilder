import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getDatabaseInfo, openDatabases, type Databases } from '../../src/main/db/databases'
import { cardsMigrations, userMigrations } from '../../src/main/db/migrations'
import { getSetting, setSetting } from '../../src/main/db/settings'

let folder: string
let open: Databases[]

function openAll(user = userMigrations): Databases {
  const databases = openDatabases(folder, { cards: cardsMigrations, user })
  open.push(databases)
  return databases
}

function closeAll(): void {
  for (const databases of open.splice(0)) databases.close()
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'deck-builder-test-'))
  open = []
})

afterEach(() => {
  closeAll()
  rmSync(folder, { recursive: true, force: true })
})

describe('databases', () => {
  it('creates both databases at the latest version', () => {
    const info = getDatabaseInfo(openAll())
    expect(info.cardsDbVersion).toBe(cardsMigrations.length)
    expect(info.userDbVersion).toBe(userMigrations.length)
    expect(existsSync(join(folder, 'cards.db'))).toBe(true)
    expect(existsSync(join(folder, 'user.db'))).toBe(true)
  })

  it('keeps and replaces settings across restarts', () => {
    const first = openAll()
    expect(getSetting(first.user, 'testValue')).toBeNull()
    setSetting(first.user, 'testValue', 'Pikachu')
    setSetting(first.user, 'testValue', 'Flabébé')
    closeAll()
    expect(getSetting(openAll().user, 'testValue')).toBe('Flabébé')
  })

  it('backs up user data before upgrading it', () => {
    setSetting(openAll().user, 'testValue', 'before')
    closeAll()

    const upgraded = openAll([...userMigrations, 'CREATE TABLE extra (id INTEGER) STRICT;'])
    expect(getDatabaseInfo(upgraded).userDbVersion).toBe(userMigrations.length + 1)
    expect(getSetting(upgraded.user, 'testValue')).toBe('before')

    const copy = new DatabaseSync(join(folder, `user.v${userMigrations.length}.backup.db`))
    expect(getSetting(copy, 'testValue')).toBe('before')
    copy.close()
  })

  it('makes no backup when nothing changes', () => {
    openAll()
    closeAll()
    openAll()
    expect(existsSync(join(folder, `user.v${userMigrations.length}.backup.db`))).toBe(false)
  })

  it('undoes every step of a failed upgrade and can then retry', () => {
    setSetting(openAll().user, 'testValue', 'safe')
    closeAll()

    const good = 'CREATE TABLE extra (id INTEGER) STRICT;'
    expect(() => openAll([...userMigrations, good, 'NOT VALID SQL'])).toThrow()

    const same = openAll()
    expect(getSetting(same.user, 'testValue')).toBe('safe')
    expect(getDatabaseInfo(same).userDbVersion).toBe(userMigrations.length)
    closeAll()

    const retried = openAll([...userMigrations, good])
    expect(getSetting(retried.user, 'testValue')).toBe('safe')
  })

  it('refuses data from a newer app version', () => {
    openAll([...userMigrations, 'CREATE TABLE future (id INTEGER) STRICT;'])
    closeAll()
    expect(() => openAll()).toThrow(/newer version of the app/)
  })
})
