import { z } from 'zod'
import formatsJson from '../../data/formats.json'
import type { Format } from '../shared/legality'

const format = z.strictObject({
  id: z.string(),
  name: z.string(),
  periods: z
    .array(
      z.strictObject({
        from: z.iso.date(),
        marks: z.array(z.string()).min(1),
        banned: z.array(z.string()),
      }),
    )
    .min(1),
  basicEnergyAlwaysLegal: z.boolean(),
  reprintsLegal: z.boolean(),
  setLegalFriday: z.number().int().min(1),
  excludedSets: z.array(z.string()),
})

const formats: Format[] = z.array(format).parse(formatsJson)

export function getFormat(id: string): Format {
  const found = formats.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Unknown format: ${id}`)
  return found
}
