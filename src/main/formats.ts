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
  trainerReprintsLegal: z.boolean(),
  setLegalDelayDays: z.number().int().min(0),
})

const formats: Format[] = z.array(format).parse(formatsJson)

export function getFormat(id: string): Format {
  const found = formats.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Unknown format: ${id}`)
  return found
}
