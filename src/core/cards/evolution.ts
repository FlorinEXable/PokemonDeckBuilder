import type { Card } from '../../shared/cards'

export type EvolutionLink = Pick<Card, 'name' | 'evolvesFrom'>

/**
 * The names a card evolves from and into, from first to last. Cards on the same step share a list.
 * Empty when the card has no evolutions. `links` must hold every card that evolves.
 */
export function evolutionLine(card: EvolutionLink, links: readonly EvolutionLink[]): string[][] {
  const line = [[card.name]]
  // Wrong card data must not make this go round in circles.
  const seen = new Set([card.name])
  const unseen = (names: (string | null)[]) => {
    const found = [...new Set(names)].filter((name) => name !== null && !seen.has(name)) as string[]
    for (const name of found) seen.add(name)
    return found.sort((a, b) => a.localeCompare(b, 'en'))
  }

  let earlier = unseen([card.evolvesFrom])
  while (earlier.length) {
    line.unshift(earlier)
    const names = earlier
    earlier = unseen(
      links.filter((link) => names.includes(link.name)).map((link) => link.evolvesFrom),
    )
  }
  for (;;) {
    const names = line.at(-1)!
    const later = unseen(
      links
        .filter((link) => link.evolvesFrom !== null && names.includes(link.evolvesFrom))
        .map((link) => link.name),
    )
    if (!later.length) return line.length > 1 ? line : []
    line.push(later)
  }
}
