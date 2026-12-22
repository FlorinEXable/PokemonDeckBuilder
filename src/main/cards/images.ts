import { createHash } from 'node:crypto'
import {
  access,
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises'
import { join, parse, resolve } from 'node:path'
import type { PictureProgress } from '../../shared/api'
import type { Card } from '../../shared/cards'
import { cardSources, type CardSources } from './config'
import { fallbackImageUrl, NO_SUCH_CARD_URL } from './fallbackImages'
import { getBytes, mapLimited, type HttpOptions } from './http'
import { imageUrl } from './tcgdex'

export type ImageCard = Pick<Card, 'id' | 'setId' | 'number' | 'image'>

export interface CardImage {
  data: Uint8Array
  type: string
}

const FORMATS = [
  { extension: 'webp', type: 'image/webp', matches: (text: string) => /^RIFF.{4}WEBP/s.test(text) },
  { extension: 'png', type: 'image/png', matches: (text: string) => text.startsWith('\x89PNG') },
]

/** Pictures downloaded at once by `downloadAll`. */
const PARALLEL = 6
/** After this many failures without a success, a source or the internet is gone. */
const MAX_FAILURES = 10

export type ImageStore = ReturnType<typeof createImageStore>

/** Keeps card pictures in `folder`, downloading each one the first time it is needed. */
export function createImageStore(
  folder: string,
  findCard: (id: string) => ImageCard | undefined,
  options: HttpOptions = {},
  sources: CardSources = cardSources,
) {
  const loading = new Map<string, Promise<CardImage | null>>()
  /** Cards without a picture in any source. Forgotten on exit, as one may be added later. */
  const missing = new Set<string>()
  let cardBack: Promise<string> | undefined
  /** Earlier folders that still hold pictures. */
  const oldFolders = new Set<string>()
  /** Moves run one after another, so a later one also takes what an earlier one brought. */
  let lastMove: Promise<void> = Promise.resolve()
  let writes = 0
  /** Pictures being written right now. */
  const saving = new Set<Promise<void>>()

  /** Null means that no source has a picture. Rejects when a source cannot be reached. */
  function get(id: string): Promise<CardImage | null> {
    let image = loading.get(id)
    if (!image) {
      image = load(id).finally(() => loading.delete(id))
      loading.set(id, image)
    }
    return image
  }

  async function load(id: string): Promise<CardImage | null> {
    const card = findSafeCard(id)
    if (!card || missing.has(id)) return null
    const saved = await read(id)
    if (saved) return saved
    const image = await download(card, options)
    if (!image) return null
    // A full disk or an unplugged drive should not hide a picture that was just downloaded.
    await save(image.fileName, image.data).catch((error: unknown) =>
      console.error(`The picture of card ${id} was not saved:`, error),
    )
    return { data: image.data, type: image.type }
  }

  /** The id becomes a file name, so nothing that could point elsewhere is allowed in it. */
  function findSafeCard(id: string): ImageCard | undefined {
    const card = findCard(id)
    return card && /^[\w.-]+$/.test(card.id) ? card : undefined
  }

  /**
   * Saves the picture of every card that does not have one yet. Rejects when pictures cannot be
   * saved or the main source is gone, and when `signal` stops it. Pictures saved until then are
   * kept. Without the fallback, only the cards that need it fail.
   */
  async function downloadAll(
    ids: readonly string[],
    signal: AbortSignal,
    onProgress: (progress: PictureProgress) => void = () => {},
  ): Promise<{ saved: number; missing: number; failed: number }> {
    const counts = { saved: 0, missing: 0, failed: 0 }
    const present = await getSavedIds()
    const wanted = ids.filter((id) => !present.has(id))
    const progress = { done: ids.length - wanted.length, total: ids.length }
    onProgress({ ...progress })

    const failuresInARow = { main: 0, fallback: 0 }
    const hasFallback = () => failuresInARow.fallback < MAX_FAILURES
    const downloadOne = async (id: string) => {
      signal.throwIfAborted()
      const card = findSafeCard(id)
      try {
        // It may have been viewed, and so saved, since the start.
        if (card && (await read(id))) return
        const image =
          card && !missing.has(id)
            ? await download(card, { ...options, signal }, hasFallback)
            : null
        signal.throwIfAborted()
        if (!image) {
          counts.missing++
          return
        }
        failuresInARow[image.source] = 0
        await save(image.fileName, image.data).catch((cause: unknown) => {
          throw new SaveError(`Pictures cannot be saved in ${folder}.`, { cause })
        })
        counts.saved++
      } catch (error) {
        if (signal.aborted || error instanceof SaveError) throw error
        console.error(`The picture of card ${id} was not downloaded:`, error)
        counts.failed++
        const source = error instanceof FallbackError ? 'fallback' : 'main'
        failuresInARow[source]++
        if (failuresInARow.main >= MAX_FAILURES) throw error
      }
    }
    await mapLimited(wanted, PARALLEL, async (id) => {
      await downloadOne(id)
      progress.done++
      onProgress({ ...progress })
    })
    return counts
  }

  async function getSavedIds(): Promise<Set<string>> {
    const names = await Promise.all(
      [folder, ...oldFolders].map((source) => readdir(source).catch(() => [])),
    )
    return new Set(names.flat().flatMap((name) => pictureId(name) ?? []))
  }

  async function read(id: string): Promise<CardImage | null> {
    const saved = await readFrom(folder, id)
    if (saved || !oldFolders.size) return saved
    for (const old of oldFolders) {
      const waiting = await readFrom(old, id).catch(() => null)
      if (waiting) return waiting
    }
    // It may have been moved between the two looks.
    return readFrom(folder, id)
  }

  async function readFrom(source: string, id: string): Promise<CardImage | null> {
    for (const { extension, type } of FORMATS) {
      try {
        return { data: await readFile(join(source, `${id}.${extension}`)), type }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    return null
  }

  function save(name: string, data: Uint8Array): Promise<void> {
    const write = put(folder, name, (partial) => writeFile(partial, data))
    saving.add(write)
    const finish = () => saving.delete(write)
    write.then(finish, finish)
    return write
  }

  /**
   * Written under another name first, so closing the app never leaves half a picture. The name is
   * different each time, because a picture can be downloaded and moved at the same moment.
   */
  async function put(
    target: string,
    name: string,
    write: (path: string) => Promise<void>,
  ): Promise<void> {
    await mkdir(target, { recursive: true })
    const partial = join(target, `${name}.${++writes}.partial`)
    try {
      await write(partial)
      await rename(partial, join(target, name))
    } catch (error) {
      await rm(partial, { force: true })
      throw error
    }
  }

  /** Null, also remembered in `missing`, when no source has a picture. */
  async function download(card: ImageCard, http: HttpOptions, hasFallback = () => true) {
    const found = await request(card, http, hasFallback)
    if (!found) {
      missing.add(card.id)
      return null
    }
    const { data, source } = found
    const format = formatOf(data)
    if (!format) {
      const message = `The picture of card ${card.id} is not a WebP or PNG image.`
      throw source === 'fallback' ? new FallbackError(message) : new Error(message)
    }
    return { data, source, type: format.type, fileName: `${card.id}.${format.extension}` }
  }

  async function request(
    card: ImageCard,
    http: HttpOptions,
    hasFallback: () => boolean,
  ): Promise<{ data: Uint8Array; source: 'main' | 'fallback' } | null> {
    const main = card.image && (await getBytes(imageUrl(card.image), http))
    if (main) return { data: main, source: 'main' }
    const { imageSource, imageNumbers } = sources.sets[card.setId] ?? {}
    const number = imageNumbers ? imageNumbers[card.number] : card.number
    if (!imageSource || !number) return null
    if (!hasFallback()) throw new FallbackError('Skipped, because the fallback does not answer.')
    const [data, back] = await Promise.all([
      getBytes(fallbackImageUrl(imageSource, number), http),
      getCardBack(),
    ]).catch((cause: unknown) => {
      throw new FallbackError(cause instanceof Error ? cause.message : String(cause), { cause })
    })
    return data && hash(data) !== back ? { data, source: 'fallback' } : null
  }

  /** The fallback source answers with a card back, not an error, when it lacks a card. */
  function getCardBack(): Promise<string> {
    cardBack ??= getBytes(NO_SUCH_CARD_URL, options).then(
      (data) => (data ? hash(data) : ''),
      (error: unknown) => {
        cardBack = undefined
        throw error
      },
    )
    return cardBack
  }

  /** Rejects, and keeps the current folder, when pictures cannot be saved in the new one. */
  async function setFolder(target: string): Promise<void> {
    await put(target, 'write-test', (path) => writeFile(path, ''))
    await rm(join(target, 'write-test'), { force: true })
    folder = target
  }

  /**
   * Brings the pictures from an earlier folder. Any other file there is left alone. Rejects when
   * some could not be moved; those are still shown from the earlier folder.
   */
  function moveFrom(source: string): Promise<void> {
    oldFolders.add(source)
    const move = lastMove.then(async () => {
      await movePictures(source, folder)
      oldFolders.delete(source)
    })
    lastMove = move.catch(() => {})
    return move
  }

  async function movePictures(source: string, target: string): Promise<void> {
    // One folder can have several spellings. Moving it onto itself would delete everything.
    if ((await realFolder(source)) === (await realFolder(target))) return
    // A picture that is still being written there would be left behind.
    await Promise.allSettled(saving)
    const names = await readdir(source).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      // Without its drive, the folder is out of reach rather than empty.
      await access(parse(resolve(source)).root)
      return []
    })
    const pictures = names.filter((name) => {
      const id = pictureId(name)
      return id !== undefined && findCard(id) !== undefined
    })
    // Copied, not renamed, because the new folder is often on another drive.
    const failures: unknown[] = []
    await mapLimited(pictures, 8, async (name) => {
      try {
        await put(target, name, (partial) => copyFile(join(source, name), partial))
        await rm(join(source, name))
      } catch (error) {
        failures.push(error)
      }
    })
    if (failures.length) {
      throw new Error(`${failures.length} of ${pictures.length} pictures were not moved.`, {
        cause: failures[0],
      })
    }
    // Fails when other files are left, which is fine.
    await rmdir(source).catch(() => {})
  }

  return { get, downloadAll, getFolder: () => folder, setFolder, moveFrom }
}

class SaveError extends Error {}
class FallbackError extends Error {}

/** The card a file belongs to. Undefined for files that are not pictures. */
const pictureId = (fileName: string) => /^(.+)\.(?:webp|png)$/.exec(fileName)?.[1]

const realFolder = (path: string) => realpath(path).catch(() => resolve(path))

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

function formatOf(data: Uint8Array) {
  const start = Buffer.from(data.subarray(0, 12)).toString('latin1')
  return FORMATS.find((format) => format.matches(start))
}
