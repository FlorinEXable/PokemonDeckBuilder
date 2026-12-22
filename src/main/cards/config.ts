import { z } from 'zod'
import correctionsJson from '../../../data/corrections.json'
import sourcesJson from '../../../data/card-sources.json'
import type { Correction } from '../../core/cards/enrich'

const modifier = z.strictObject({ type: z.string(), value: z.string().nullable() })

const correction = z.strictObject({
  id: z.string(),
  reason: z.string(),
  set: z
    .strictObject({
      name: z.string(),
      hp: z.number().int(),
      stage: z.string(),
      evolvesFrom: z.string(),
      retreat: z.number().int(),
      mark: z.string().nullable(),
      trainerType: z.string(),
      energyType: z.enum(['Basic', 'Special']),
      effect: z.string(),
      types: z.array(z.string()),
      tags: z.array(z.string()),
      weaknesses: z.array(modifier),
      resistances: z.array(modifier),
      abilities: z.array(
        z.strictObject({ name: z.string(), type: z.string(), effect: z.string().nullable() }),
      ),
      attacks: z.array(
        z.strictObject({
          name: z.string(),
          cost: z.array(z.string()),
          damage: z.number().int().nullable(),
          damageSymbol: z.string().nullable(),
          effect: z.string().nullable(),
        }),
      ),
    })
    .partial(),
})

const sources = z.strictObject({
  series: z.array(z.string()),
  marks: z.array(z.string()),
  sets: z.record(
    z.string(),
    z.strictObject({
      /** Set id in the second source, or null when it is known to have no file. */
      tagSource: z.string().nullable(),
      /** Set id for fallback pictures. Without `imageNumbers`, both sources must use the same numbers. */
      imageSource: z.string().optional(),
      /** Our number to the fallback's, for a set it numbers differently. Others get no picture. */
      imageNumbers: z.record(z.string(), z.string()).optional(),
      /** Real number of cards, when the main source announces a wrong one. */
      cards: z.number().int().optional(),
      legalFrom: z.iso.date().optional(),
    }),
  ),
})

export type CardSources = z.infer<typeof sources>

export const cardSources: CardSources = sources.parse(sourcesJson)
export const corrections: Correction[] = z.array(correction).parse(correctionsJson)
