const ORDINARY = new Set(['common', 'uncommon', 'rare', 'double rare', 'ace spec rare'])

/**
 * Lower for the version of a card that most people have: ordinary ones, then promos and those
 * without a rarity, then all special ones. A rarity the app does not know counts as special.
 */
export function rarityRank(rarity: string | null): number {
  const name = rarity?.toLowerCase() ?? 'promo'
  if (ORDINARY.has(name)) return 0
  return name === 'promo' ? 1 : 2
}
