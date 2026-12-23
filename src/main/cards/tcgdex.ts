import { z } from 'zod'
import {
  basicEnergyName,
  basicEnergyType,
  cleanMark,
  cleanModifier,
  cleanStage,
  cleanText,
  parseDamage,
} from '../../core/cards/normalize'
import { cheapestOf } from '../../core/prices'
import type { Card, CardSet } from '../../shared/cards'
import type { Price, PriceVersion } from '../../shared/prices'
import { getJson, type HttpOptions } from './http'

/** The only module that knows the main source, https://tcgdex.dev. */

const REST = 'https://api.tcgdex.net/v2/en'
const GRAPHQL = 'https://api.tcgdex.net/v2/graphql'
const PAGE_SIZE = 1_000

const CARD_FIELDS = `
  id localId name category image illustrator rarity hp types stage evolveFrom effect
  trainerType retreat regulationMark
  set { id }
  abilities { type name effect }
  attacks { cost name effect damage }
  weaknesses { type value }
  resistances { type value }
  variants { normal reverse holo wPromo }`

const text = z.string().nullish()
/** Ids go into queries and addresses, so nothing unexpected is allowed in them. */
const id = z.string().regex(/^[\w.-]+$/)
const modifiers = z.array(z.object({ type: z.string(), value: text })).nullish()

const seriesSchema = z.object({
  id,
  name: z.string(),
  sets: z.array(z.object({ id, cardCount: z.object({ total: z.number().int() }) })).min(1),
})

const setSchema = z.object({
  id,
  name: z.string().min(1),
  releaseDate: z.iso.date().nullish(),
  abbreviation: z.object({ official: text }).nullish(),
  logo: text,
  symbol: text,
})

export const tcgdexCardSchema = z.object({
  id: z.string().min(1),
  localId: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['Pokemon', 'Trainer', 'Energy']),
  image: text,
  illustrator: text,
  rarity: text,
  hp: z.number().int().nullish(),
  types: z.array(z.string()).nullish(),
  stage: text,
  evolveFrom: text,
  effect: text,
  trainerType: text,
  retreat: z.number().int().nullish(),
  regulationMark: text,
  set: z.object({ id: z.string() }),
  abilities: z.array(z.object({ type: z.string(), name: z.string(), effect: text })).nullish(),
  attacks: z
    .array(
      z.object({
        cost: z.array(z.string()).nullish(),
        name: z.string(),
        effect: text,
        damage: z.union([z.string(), z.number()]).nullish(),
      }),
    )
    .nullish(),
  weaknesses: modifiers,
  resistances: modifiers,
  variants: z
    .object({ normal: z.boolean(), reverse: z.boolean(), holo: z.boolean(), wPromo: z.boolean() })
    .nullish(),
})

const cardsSchema = z.object({
  data: z.object({ cards: z.array(tcgdexCardSchema) }),
})

/** In euros. The source writes 0 for a trend it does not know. */
const euros = z.number().nonnegative().nullish()
const pricing = z
  .object({
    /** The figures named "holo" are those of the reverse holo that shares its product. */
    cardmarket: z
      .object({
        unit: z.literal('EUR'),
        updated: z.iso.datetime(),
        idProduct: z.number().int(),
        trend: euros,
        'trend-holo': euros,
      })
      .nullish(),
  })
  .nullish()

const cardPricesSchema = z.object({
  id: z.string(),
  pricing,
  variants_detailed: z
    .array(
      z.object({
        type: z.string().min(1),
        size: text,
        foil: text,
        stamp: z.array(z.string()).nullish(),
        pricing,
      }),
    )
    .nullish(),
})

export interface SetListing {
  id: string
  seriesId: string
  seriesName: string
  /** Number of cards the source says the set has. */
  cards: number
}

/** Lists only the sets of one series, which is how Pokémon TCG Pocket stays out. */
export async function listSets(seriesId: string, options: HttpOptions): Promise<SetListing[]> {
  const series = await getJson(`${REST}/series/${seriesId}`, seriesSchema, options)
  return series.sets.map((set) => ({
    id: set.id,
    seriesId: series.id,
    seriesName: series.name,
    cards: set.cardCount.total,
  }))
}

/** Set details come from REST because GraphQL leaves out the release date and Live code. */
export async function getSet(listing: SetListing, options: HttpOptions): Promise<CardSet> {
  const set = await getJson(`${REST}/sets/${listing.id}`, setSchema, options)
  return {
    id: listing.id,
    name: set.name,
    seriesId: listing.seriesId,
    seriesName: listing.seriesName,
    liveCode: set.abbreviation?.official ?? null,
    releaseDate: set.releaseDate ?? null,
    legalFrom: null,
    logo: set.logo ?? null,
    symbol: set.symbol ?? null,
  }
}

/** The only size saved. It is sharp enough for a card page, at about 90 KB. */
export function imageUrl(image: string): string {
  return `${image}/high.webp`
}

export async function getSetCards(setId: string, options: HttpOptions): Promise<Card[]> {
  const query = `{ cards(
    filters: { id: "${setId}-" }, pagination: { page: 1, itemsPerPage: ${PAGE_SIZE} }
  ) { ${CARD_FIELDS} } }`
  const result = await getJson(GRAPHQL, cardsSchema, options, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  })
  const cards = result.data.cards
  if (cards.length >= PAGE_SIZE) throw new Error(`Set ${setId} is too large for one request.`)
  // The filter matches part of an id: "30th-" also finds "30th-c-001".
  return cards.filter((card) => card.set.id === setId).map(toCard)
}

/** Prices exist only in REST, one card at a time. Uses the price trend of Cardmarket. */
export async function getCardPrices(cardId: string, options: HttpOptions): Promise<PriceVersion[]> {
  const url = `${REST}/cards/${encodeURIComponent(cardId)}`
  return toPrices(await getJson(url, cardPricesSchema, options))
}

export function toPrices(raw: z.infer<typeof cardPricesSchema>): PriceVersion[] {
  const all = raw.variants_detailed ?? []
  const productOf = (version: (typeof all)[number]) => version.pricing?.cardmarket
  // Scarlet & Violet has figures only for the whole card, which are those of its plain versions.
  const shared = all.some(productOf) ? null : raw.pricing?.cardmarket
  const versions = new Map<string, PriceVersion>()
  for (const version of all) {
    // Oversized cards cannot be played.
    if ((version.size ?? 'standard') !== 'standard') continue
    const foil = version.foil ?? ''
    const stamp = (version.stamp ?? []).join(' ')
    const product = productOf(version) ?? (foil || stamp ? null : shared)
    let price: Price | null = null
    if (product) {
      const date = product.updated.slice(0, 10)
      const plain = toPrice(product.trend, date)
      const reverse = toPrice(product['trend-holo'], date)
      const isShared =
        product === shared ||
        all.some(
          (other) => other.type !== 'reverse' && productOf(other)?.idProduct === product.idProduct,
        )
      // The plain figure of a shared product belongs to the other variant.
      if (version.type === 'reverse') price = reverse ?? (isShared ? null : plain)
      else price = plain
    }
    const key = JSON.stringify([version.type, foil, stamp])
    versions.set(key, {
      variant: version.type,
      foil,
      stamp,
      price: cheapestOf([versions.get(key)?.price ?? null, price]),
    })
  }
  return [...versions.values()]
}

function toPrice(amount: number | null | undefined, date: string): Price | null {
  const cents = Math.round((amount ?? 0) * 100)
  return cents > 0 ? { cents, date } : null
}

export function toCard(raw: z.infer<typeof tcgdexCardSchema>): Card {
  const basicEnergy = raw.category === 'Energy' ? basicEnergyName(raw.name) : null
  // The source leaves out the type of most Basic Energy.
  const energyType = basicEnergy && basicEnergyType(basicEnergy)
  return {
    id: raw.id,
    setId: raw.set.id,
    number: raw.localId,
    name: basicEnergy ?? raw.name.trim(),
    category: raw.category,
    hp: raw.hp ?? null,
    stage: cleanStage(raw.stage),
    evolvesFrom: raw.evolveFrom || null,
    retreat: raw.retreat ?? null,
    mark: cleanMark(raw.regulationMark),
    rarity: raw.rarity && raw.rarity !== 'None' ? raw.rarity : null,
    artist: raw.illustrator || null,
    trainerType: raw.trainerType || null,
    // The source calls many Special Energy cards "Normal", so its own field is not used.
    energyType: raw.category === 'Energy' ? (basicEnergy ? 'Basic' : 'Special') : null,
    effect: cleanText(raw.effect),
    image: raw.image || null,
    types: energyType ? [energyType] : (raw.types ?? []),
    attacks: (raw.attacks ?? []).map((attack) => ({
      name: attack.name,
      cost: attack.cost ?? [],
      ...parseDamage(attack.damage),
      effect: cleanText(attack.effect),
    })),
    abilities: (raw.abilities ?? []).map((ability) => ({
      name: ability.name,
      type: ability.type,
      effect: cleanText(ability.effect),
    })),
    weaknesses: toModifiers(raw.weaknesses),
    resistances: toModifiers(raw.resistances),
    tags: [],
    variants: [
      raw.variants?.normal && 'normal',
      raw.variants?.reverse && 'reverse',
      raw.variants?.holo && 'holo',
      raw.variants?.wPromo && 'promo',
    ].filter((variant) => typeof variant === 'string'),
  }
}

function toModifiers(raw: z.infer<typeof modifiers>) {
  return (raw ?? []).map(({ type, value }) => ({ type, value: cleanModifier(value) }))
}
