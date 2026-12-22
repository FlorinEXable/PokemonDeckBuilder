import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardSources } from '../../src/main/cards/config'
import { NO_SUCH_CARD_URL } from '../../src/main/cards/fallbackImages'
import { createImageStore, type ImageCard } from '../../src/main/cards/images'

const WEBP = 'RIFF\x01\x02\x03\x04WEBPdata'
const PNG = '\x89PNG\r\n\x1a\ndata'
const CARD_BACK = '\x89PNG\r\n\x1a\nback'
const MAIN = 'https://assets.tcgdex.net/en/sv/sv05/001'
const FALLBACK = 'https://images.scrydex.com/pokemon/svp-85/large'

const SOURCES: CardSources = {
  series: [],
  marks: [],
  sets: {
    svp: { tagSource: 'svp', imageSource: 'svp' },
    '30th-c': { tagSource: 'me55c' },
  },
}
const CARDS: ImageCard[] = [
  { id: 'sv05-001', setId: 'sv05', number: '001', image: MAIN },
  { id: 'svp-085', setId: 'svp', number: '085', image: null },
  { id: '30th-c-004', setId: '30th-c', number: '004', image: null },
  { id: 'svp-190', setId: 'svp', number: '190', image: `${MAIN}-gone` },
  { id: '../user', setId: 'sv05', number: '1', image: MAIN },
]

let folder: string
let requests: string[]
let answers: Record<string, () => Response>

const image = (text: string) => () => new Response(Buffer.from(text, 'latin1'))

beforeEach(() => {
  folder = join(mkdtempSync(join(tmpdir(), 'deck-builder-images-')), 'images')
  requests = []
  answers = {
    [`${MAIN}/high.webp`]: image(WEBP),
    [FALLBACK]: image(PNG),
    [NO_SUCH_CARD_URL]: image(CARD_BACK),
  }
})

afterEach(() => rmSync(join(folder, '..'), { recursive: true, force: true }))

function store() {
  const fakeFetch = async (url: string | URL | Request) => {
    requests.push(String(url))
    return answers[String(url)]?.() ?? new Response('', { status: 404 })
  }
  return createImageStore(
    folder,
    (id) => CARDS.find((card) => card.id === id),
    { fetch: fakeFetch as typeof fetch, retryDelayMs: 0 },
    SOURCES,
  )
}

const offline = () => {
  throw new TypeError('fetch failed')
}

describe('card pictures', () => {
  it('downloads a picture once and then works offline', async () => {
    const images = store()
    const [first, second] = await Promise.all([images.get('sv05-001'), images.get('sv05-001')])
    expect(first?.type).toBe('image/webp')
    expect(second).toBe(first)
    expect(requests).toHaveLength(1)
    expect(readdirSync(folder)).toEqual(['sv05-001.webp'])

    answers = { [`${MAIN}/high.webp`]: offline }
    const saved = await store().get('sv05-001')
    expect(Buffer.from(saved!.data).toString('latin1')).toBe(WEBP)
    expect(requests).toHaveLength(1)
  })

  it('uses the fallback for a card without a picture', async () => {
    expect((await store().get('svp-085'))?.type).toBe('image/png')
    expect(readdirSync(folder)).toEqual(['svp-085.png'])
  })

  it('uses the fallback when the main source has lost its picture', async () => {
    answers[FALLBACK.replace('svp-85', 'svp-190')] = image(PNG)
    expect((await store().get('svp-190'))?.type).toBe('image/png')
    expect(requests[0]).toBe(`${MAIN}-gone/high.webp`)
  })

  it('treats the card back of the fallback as missing', async () => {
    answers[FALLBACK] = image(CARD_BACK)
    const images = store()
    expect(await images.get('svp-085')).toBeNull()
    expect(existsSync(folder)).toBe(false)
    const asked = requests.length
    expect(await images.get('svp-085')).toBeNull()
    expect(requests).toHaveLength(asked)
  })

  it('does not ask the fallback about sets that it numbers differently', async () => {
    expect(await store().get('30th-c-004')).toBeNull()
    expect(requests).toEqual([])
  })

  it('saves nothing when offline, and tries again later', async () => {
    const images = store()
    const online = answers
    answers = { [FALLBACK]: offline, [NO_SUCH_CARD_URL]: offline }
    await expect(images.get('svp-085')).rejects.toThrow(/Could not reach images.scrydex.com/)
    expect(existsSync(folder)).toBe(false)
    answers = online
    expect(await images.get('svp-085')).not.toBeNull()
  })

  it('refuses an answer that is not a picture', async () => {
    answers[`${MAIN}/high.webp`] = image('<html>')
    await expect(store().get('sv05-001')).rejects.toThrow(/not a WebP or PNG/)
    expect(existsSync(folder)).toBe(false)
  })

  it('moves its pictures to a new folder and leaves other files alone', async () => {
    const images = store()
    await images.get('sv05-001')
    await images.get('svp-085')
    writeFileSync(join(folder, 'holiday.png'), 'mine')
    const target = join(folder, '..', 'other drive', 'pictures')
    await images.setFolder(target)
    await images.moveFrom(folder)
    expect(readdirSync(target).sort()).toEqual(['sv05-001.webp', 'svp-085.png'])
    expect(readdirSync(folder)).toEqual(['holiday.png'])

    const asked = requests.length
    expect((await images.get('sv05-001'))?.type).toBe('image/webp')
    expect(requests).toHaveLength(asked)
  })

  it('removes the old folder when it is empty, and accepts one that never existed', async () => {
    const images = store()
    await images.get('sv05-001')
    const target = join(folder, '..', 'new')
    await images.setFolder(target)
    await images.moveFrom(folder)
    expect(existsSync(folder)).toBe(false)
    await images.moveFrom(folder)
    expect(readdirSync(target)).toEqual(['sv05-001.webp'])
  })

  it('moves the other pictures when one fails, and can finish later', async () => {
    const images = store()
    await images.get('sv05-001')
    await images.get('svp-085')
    const target = join(folder, '..', 'new')
    await images.setFolder(target)
    mkdirSync(join(target, 'sv05-001.webp'))
    await expect(images.moveFrom(folder)).rejects.toThrow('1 of 2 pictures')
    expect(readdirSync(folder)).toEqual(['sv05-001.webp'])
    expect(readdirSync(target).sort()).toEqual(['sv05-001.webp', 'svp-085.png'])

    rmSync(join(target, 'sv05-001.webp'), { recursive: true })
    const asked = requests.length
    expect((await images.get('sv05-001'))?.type).toBe('image/webp')
    expect(requests).toHaveLength(asked)
    await images.moveFrom(folder)
    expect(existsSync(folder)).toBe(false)
  })

  it('shows saved pictures without a connection during a move', async () => {
    const images = store()
    await images.get('sv05-001')
    await images.get('svp-085')
    answers = { [`${MAIN}/high.webp`]: offline, [FALLBACK]: offline, [NO_SUCH_CARD_URL]: offline }
    await images.setFolder(join(folder, '..', 'new'))
    const move = images.moveFrom(folder)
    expect(await images.get('sv05-001')).not.toBeNull()
    expect(await images.get('svp-085')).not.toBeNull()
    await move
  })

  it('keeps every picture when the new folder is the old one, spelled differently', async () => {
    const images = store()
    await images.get('sv05-001')
    const link = join(folder, '..', 'link')
    symlinkSync(folder, link, 'junction')
    const spellings = process.platform === 'win32' ? [link, folder.toUpperCase()] : [link]
    for (const spelling of spellings) {
      await images.setFolder(spelling)
      await images.moveFrom(folder)
      expect(readdirSync(folder)).toEqual(['sv05-001.webp'])
    }
  })

  it.runIf(process.platform === 'win32')('does not take a missing drive for empty', async () => {
    const letter = [...'QRSTUVWXYZ'].find((name) => !existsSync(`${name}:\\`))
    await expect(store().moveFrom(`${letter}:\\pictures`)).rejects.toThrow()
  })

  it('keeps the current folder when the new one cannot be used', async () => {
    const images = store()
    mkdirSync(folder)
    writeFileSync(join(folder, 'file'), '')
    await expect(images.setFolder(join(folder, 'file', 'pictures'))).rejects.toThrow()
    expect(images.getFolder()).toBe(folder)
  })

  it('still shows a picture that cannot be saved', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    writeFileSync(folder, 'a file in the way')
    expect((await store().get('sv05-001'))?.type).toBe('image/webp')
    expect(log).toHaveBeenCalledOnce()
    log.mockRestore()
  })

  it('refuses ids that point outside the folder, and unknown cards', async () => {
    expect(await store().get('../user')).toBeNull()
    expect(await store().get('sv99-001')).toBeNull()
    expect(requests).toEqual([])
  })
})
