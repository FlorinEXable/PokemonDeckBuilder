import type { CardFilters } from '../../shared/browse'
import type { Legality } from '../../shared/legality'

export const LEGALITY_LABELS: Record<Legality['status'], string> = {
  legal: 'Legal',
  'not-yet-legal': 'Not legal yet',
  'not-legal': 'Not legal',
}

export const OWNED_LABELS: Record<CardFilters['owned'][number], string> = {
  owned: 'Owned',
  'not-owned': 'Not owned',
}

const VARIANT_LABELS: Readonly<Record<string, string>> = {
  normal: 'Normal',
  holo: 'Holo',
  reverse: 'Reverse holo',
}
export const variantLabel = (variant: string) => VARIANT_LABELS[variant] ?? capitalize(variant)

/** The source mixes "Double rare" and "Ultra Rare". */
export const capitalize = (text: string) =>
  text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())

export function kindLabel(kind: string): string {
  if (kind === 'Pokemon') return 'Pokémon'
  // Only for a Trainer whose kind is missing from the card data.
  return kind === 'Trainer' ? 'Other Trainer' : kind
}

/** From YYYY-MM-DD. */
export function formatDate(date: string | null): string {
  if (!date) return 'Unknown'
  return new Date(date).toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' })
}

/** "1 game" or "2 games". */
export const countLabel = (count: number, thing: string) =>
  `${count.toLocaleString('en')} ${thing}${count === 1 ? '' : 's'}`
