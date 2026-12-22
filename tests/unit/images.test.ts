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
import { cardSources, type CardSources } from '../../src/main/cards/config'
import { NO_SUCH_CARD_URL } from '../../src/main/cards/fallbackImages'
import { createImageStore, type ImageCard } from '../../src/main/cards/images'
import { createPictureDownloader } from '../../src/main/cards/pictureDownload'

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

  it('translates the numbers of a set that the fallback numbers differently', async () => {
    SOURCES.sets['30th-c'] = {
      tagSource: 'me55c',
      imageSource: 'me55c',
      imageNumbers: { '004': '11g' },
    }
    try {
      answers['https://images.scrydex.com/pokemon/me55c-11g/large'] = image(PNG)
      expect((await store().get('30th-c-004'))?.type).toBe('image/png')
      // A number that is not in the table must not be guessed.
      SOURCES.sets['30th-c'].imageNumbers = { '001': '4' }
      rmSync(folder, { recursive: true })
      const asked = requests.length
      expect(await store().get('30th-c-004')).toBeNull()
      expect(requests).toHaveLength(asked)
    } finally {
      SOURCES.sets['30th-c'] = { tagSource: 'me55c' }
    }
  })

  it('has a different picture for each of the 30 Classic Collection cards', () => {
    const numbers = cardSources.sets['30th-c']!.imageNumbers!
    const expected = Array.from({ length: 30 }, (_, index) => String(index + 1).padStart(3, '0'))
    expect(Object.keys(numbers).sort()).toEqual(expected)
    expect(new Set(Object.values(numbers)).size).toBe(30)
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

  const run = (
    images: ReturnType<typeof store>,
    onProgress?: Parameters<typeof images.downloadAll>[2],
    signal = new AbortController().signal,
    ids = CARDS.map((card) => card.id),
  ) => images.downloadAll(ids, signal, onProgress)

  it('downloads the pictures that are not saved yet', async () => {
    const images = store()
    await images.get('sv05-001')
    const asked = requests.length
    const progress: number[] = []
    // svp-190 has no picture anywhere, 30th-c-004 has no source, and ../user is not safe.
    const result = await run(images, ({ done, total }) => progress.push(done / total))
    expect(result).toEqual({ saved: 1, missing: 3, failed: 0 })
    expect(progress).toEqual([0.2, 0.4, 0.6, 0.8, 1])
    expect(requests.slice(asked)).not.toContain(`${MAIN}/high.webp`)
    expect(readdirSync(folder).sort()).toEqual(['sv05-001.webp', 'svp-085.png'])
    expect(await run(images)).toEqual({ saved: 0, missing: 3, failed: 0 })
  })

  /** Many cards with the same picture. */
  const many = Array.from({ length: 200 }, (_, index) => `many-${index}`)
  const manyStore = (answer: () => Response) =>
    createImageStore(
      folder,
      (id) => ({ id, setId: 'sv05', number: '1', image: MAIN }),
      {
        fetch: (async (url: string) => {
          requests.push(url)
          return answer()
        }) as unknown as typeof fetch,
        retryDelayMs: 0,
      },
      SOURCES,
    )

  it('counts single failures and goes on', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    let calls = 0
    const images = manyStore(() =>
      ++calls % 5 ? image(WEBP)() : new Response('', { status: 403 }),
    )
    const result = await run(images, undefined, undefined, many)
    expect(result).toEqual({ saved: 160, missing: 0, failed: 40 })
    log.mockRestore()
  })

  it('gives up when nothing arrives any more', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const images = manyStore(offline)
    await expect(run(images, undefined, undefined, many)).rejects.toThrow(/internet connection/)
    expect(requests.length).toBeLessThan(100)
    log.mockRestore()
  })

  it.each([
    ['is gone', offline],
    ['sends something else', () => new Response(`Busy ${requests.length}`)],
  ])('goes on without the fallback when only that %s', async (_name, broken) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const images = createImageStore(
      folder,
      // The first 50 cards have a picture only in the fallback.
      (id) =>
        Number(id.slice(5)) < 50
          ? { id, setId: 'svp', number: '85', image: null }
          : { id, setId: 'sv05', number: '1', image: MAIN },
      {
        fetch: (async (url: string) => {
          requests.push(url)
          return url.startsWith(MAIN) ? image(WEBP)() : broken()
        }) as unknown as typeof fetch,
        retryDelayMs: 0,
      },
      SOURCES,
    )
    const result = await run(images, undefined, undefined, many)
    expect(result).toEqual({ saved: 150, missing: 0, failed: 50 })
    const asked = new Set(requests.filter((url) => !url.startsWith(MAIN)))
    expect(asked).toEqual(new Set([FALLBACK, NO_SUCH_CARD_URL]))
    // It stops asking, instead of trying three times for each of the 50 cards.
    expect(requests.filter((url) => url === FALLBACK).length).toBeLessThan(60)
    log.mockRestore()
  })

  it('reports a download that was stopped or that failed', async () => {
    const hanging = createPictureDownloader(
      {
        downloadAll: (_ids, signal) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason as Error))
          }),
      },
      () => many,
    )
    const stopped = hanging.run()
    expect(hanging.isRunning()).toBe(true)
    hanging.cancel()
    expect(await stopped).toEqual({ status: 'cancelled' })
    expect(hanging.isRunning()).toBe(false)

    const failing = createPictureDownloader(
      { downloadAll: () => Promise.reject(new Error('The disk is full.')) },
      () => many,
    )
    expect(await failing.run()).toEqual({ status: 'failed', message: 'The disk is full.' })
  })

  it('stops at once when pictures cannot be saved', async () => {
    writeFileSync(folder, 'a file in the way')
    const images = manyStore(image(WEBP))
    await expect(run(images, undefined, undefined, many)).rejects.toThrow(/cannot be saved in/)
    expect(requests.length).toBeLessThan(20)
  })

  it('can be stopped and continued', async () => {
    const abort = new AbortController()
    const images = manyStore(image(WEBP))
    const stopAt = ({ done }: { done: number }) => done === 50 && abort.abort()
    await expect(run(images, stopAt, abort.signal, many)).rejects.toThrow()
    const saved = await vi.waitFor(() => {
      const names = readdirSync(folder)
      expect(names.every((name) => name.endsWith('.webp'))).toBe(true)
      return names.length
    })
    expect(saved).toBeGreaterThanOrEqual(50)
    expect(saved).toBeLessThan(60)
    const result = await run(images, undefined, undefined, many)
    expect(result.saved).toBeGreaterThan(140)
    expect(readdirSync(folder)).toHaveLength(200)
  })

  it('leaves nothing behind when the folder changes during a download', async () => {
    const images = manyStore(image(WEBP))
    const target = join(folder, '..', 'new')
    let move: Promise<void> | undefined
    const change = ({ done }: { done: number }) => {
      if (done === 50) move = images.setFolder(target).then(() => images.moveFrom(folder))
    }
    await run(images, change, undefined, many)
    await move
    expect(existsSync(folder)).toBe(false)
    expect(readdirSync(target)).toHaveLength(200)
  })

  it('refuses ids that point outside the folder, and unknown cards', async () => {
    expect(await store().get('../user')).toBeNull()
    expect(await store().get('sv99-001')).toBeNull()
    expect(requests).toEqual([])
  })
})
