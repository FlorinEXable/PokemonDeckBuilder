import { z } from 'zod'
import type { ReferenceCard } from '../../core/cards/enrich'
import {
  basicEnergyName,
  cleanMark,
  cleanModifier,
  cleanText,
  parseDamage,
} from '../../core/cards/normalize'
import { getJson, type HttpOptions } from './http'

/**
 * The only module that knows the second source, https://github.com/PokemonTCG/pokemon-tcg-data.
 * It states no licence: download it, never bundle it.
 */

const BASE = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en'
const TAGS = ['Ancient', 'Future', 'Tera']

/** Reminders printed on every card of a kind. They are not part of its effect. */
const REMINDER =
  /^(You may play (only 1|any number of)|You may attach any number of|You can.t have more than 1|Attach a Pokémon Tool to 1|ACE SPEC:|Mega Evolution ex Rule)/

const modifiers = z.array(z.object({ type: z.string(), value: z.string() })).default([])

export const tagSourceCardSchema = z.object({
  name: z.string().min(1),
  supertype: z.enum(['Pokémon', 'Trainer', 'Energy']),
  subtypes: z.array(z.string()).default([]),
  number: z.string().min(1),
  hp: z.string().optional(),
  evolvesFrom: z.string().optional(),
  regulationMark: z.string().optional(),
  rules: z.array(z.string()).default([]),
  abilities: z
    .array(z.object({ name: z.string(), type: z.string(), text: z.string().optional() }))
    .default([]),
  attacks: z
    .array(
      z.object({
        name: z.string(),
        cost: z.array(z.string()).default([]),
        damage: z.string().optional(),
        text: z.string().optional(),
      }),
    )
    .default([]),
  weaknesses: modifiers,
  resistances: modifiers,
})

export async function getReferenceCards(
  setId: string,
  sourceSetId: string,
  options: HttpOptions,
): Promise<ReferenceCard[]> {
  const url = `${BASE}/${sourceSetId}.json`
  const cards = await getJson(url, z.array(tagSourceCardSchema).min(1), options)
  return cards.map((card) => toReferenceCard(setId, card))
}

export function toReferenceCard(
  setId: string,
  raw: z.infer<typeof tagSourceCardSchema>,
): ReferenceCard {
  const effect = raw.rules.filter((rule) => !REMINDER.test(rule)).join('\n')
  return {
    setId,
    number: raw.number,
    // This source adds the character: "Professor's Research (Professor Sada)".
    name: basicEnergyName(raw.name) ?? raw.name.replace(/ \([^)]*\)$/, ''),
    category: raw.supertype === 'Pokémon' ? 'Pokemon' : raw.supertype,
    hp: raw.hp ? Number(raw.hp) : null,
    stage: raw.subtypes.find((type) => /^(Basic|Stage \d)$/.test(type)) ?? null,
    evolvesFrom: raw.evolvesFrom?.replace(/ (?=[♀♂]$)/, '') ?? null,
    mark: cleanMark(raw.regulationMark),
    effect: raw.supertype === 'Pokémon' ? null : cleanText(effect),
    attacks: raw.attacks.map((attack) => ({
      name: attack.name,
      cost: attack.cost.filter((type) => type !== 'Free'),
      ...parseDamage(attack.damage),
      effect: cleanText(attack.text),
    })),
    abilities: raw.abilities.map((ability) => ({
      name: ability.name,
      type: ability.type,
      effect: cleanText(ability.text),
    })),
    weaknesses: raw.weaknesses.map(toModifier),
    resistances: raw.resistances.map(toModifier),
    tags: TAGS.filter((tag) => raw.subtypes.includes(tag)),
  }
}

function toModifier({ type, value }: { type: string; value: string }) {
  return { type, value: cleanModifier(value) }
}
