import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Card } from '../../shared/cards'
import { cardSources, type CardSources } from './config'
import { fallbackImageUrl, NO_SUCH_CARD_URL } from './fallbackImages'
import { getBytes, type HttpOptions } from './http'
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
    const card = findCard(id)
    // The id becomes a file name, so nothing that could point elsewhere is allowed in it.
    if (!card || !/^[\w.-]+$/.test(card.id) || missing.has(id)) return null
    const saved = await read(id)
    if (saved) return saved

    const data = await download(card)
    if (!data) {
      missing.add(id)
      return null
    }
    const format = formatOf(data)
    if (!format) throw new Error(`The picture of card ${id} is not a WebP or PNG image.`)
    await save(`${id}.${format.extension}`, data)
    return { data, type: format.type }
  }

  async function read(id: string): Promise<CardImage | null> {
    for (const { extension, type } of FORMATS) {
      try {
        return { data: await readFile(join(folder, `${id}.${extension}`)), type }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    return null
  }

  /** Written under another name first, so closing the app never leaves half a picture. */
  async function save(name: string, data: Uint8Array): Promise<void> {
    await mkdir(folder, { recursive: true })
    const partial = join(folder, `${name}.partial`)
    try {
      await writeFile(partial, data)
      await rename(partial, join(folder, name))
    } catch (error) {
      await rm(partial, { force: true })
      throw error
    }
  }

  async function download(card: ImageCard): Promise<Uint8Array | null> {
    const main = card.image && (await getBytes(imageUrl(card.image), options))
    if (main) return main
    const fallbackSet = sources.sets[card.setId]?.imageSource
    if (!fallbackSet) return null
    const [fallback, back] = await Promise.all([
      getBytes(fallbackImageUrl(fallbackSet, card.number), options),
      getCardBack(),
    ])
    return fallback && hash(fallback) !== back ? fallback : null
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

  return { get }
}

const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

function formatOf(data: Uint8Array) {
  const start = Buffer.from(data.subarray(0, 12)).toString('latin1')
  return FORMATS.find((format) => format.matches(start))
}
