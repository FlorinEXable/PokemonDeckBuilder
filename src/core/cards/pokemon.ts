/** Finds which Pokémon a card shows, so that Charizard also covers Mega Charizard X ex. */

const OWNER = /^.+?['’]s /
const FORM = /^(?:Mega|Radiant|Shining|Dark|Light|Alolan|Galarian|Hisuian|Paldean) /
const SUFFIX = /[ -](?:ex|EX|GX|V|VMAX|VSTAR|V-UNION|LEGEND|BREAK)$/

/** Pokémon that may have only cards with a longer name, such as Teal Mask Ogerpon. */
const ONLY_LONGER_NAMES = ['Castform', 'Ogerpon', 'Ursaluna']

/**
 * Returns a function that gives the Pokémon for a card name. Usually one, but TAG TEAM cards show
 * several. `cardNames` must hold every Pokémon card name: "Heat Rotom" is a Rotom because a card
 * named Rotom exists, while "Iron Moth" is a Pokémon of its own.
 */
export function createPokemonFinder(cardNames: Iterable<string>): (cardName: string) => string[] {
  const known = new Set(ONLY_LONGER_NAMES)
  for (const cardName of cardNames) {
    for (const name of plainNames(cardName)) if (!name.includes(' ')) known.add(name)
  }
  return (cardName) => {
    const found = plainNames(cardName).map((name) => {
      const words = name.split(' ')
      return [words.at(-1)!, words[0]!].find((word) => known.has(word)) ?? name
    })
    return [...new Set(found)]
  }
}

function plainNames(cardName: string): string[] {
  const name = cardName.replace(OWNER, '').replace(SUFFIX, '')
  return name
    .split(' & ')
    .filter((part) => part !== 'Friends')
    .map((part) => {
      const plain = part.replace(FORM, '')
      // Mega Charizard X and Y.
      return part.startsWith('Mega ') ? plain.replace(/ [XYZ]$/, '') : plain
    })
}
