import { describe, expect, it } from 'vitest'
import { evolutionLine } from '../../src/core/cards/evolution'
import { createPokemonFinder } from '../../src/core/cards/pokemon'

const LINKS = [
  ['Charmeleon', 'Charmander'],
  ['Charizard', 'Charmeleon'],
  ['Mega Charizard X ex', 'Charmeleon'],
  ['Vaporeon', 'Eevee'],
  ['Flareon', 'Eevee'],
  ['Kabuto', 'Antique Dome Fossil'],
  ['Kabutops', 'Kabuto'],
  ['Mega Greninja ex', 'Frogadier'],
  ['Loop A', 'Loop B'],
  ['Loop B', 'Loop A'],
].map(([name, evolvesFrom]) => ({ name: name!, evolvesFrom: evolvesFrom! }))

describe('evolution line', () => {
  it.each<[string, string | null, string[][]]>([
    ['Charmander', null, [['Charmander'], ['Charmeleon'], ['Charizard', 'Mega Charizard X ex']]],
    [
      'Charmeleon',
      'Charmander',
      [['Charmander'], ['Charmeleon'], ['Charizard', 'Mega Charizard X ex']],
    ],
    // Only its own line, not the other evolutions of Charmeleon.
    ['Charizard', 'Charmeleon', [['Charmander'], ['Charmeleon'], ['Charizard']]],
    ['Eevee', null, [['Eevee'], ['Flareon', 'Vaporeon']]],
    ['Antique Dome Fossil', null, [['Antique Dome Fossil'], ['Kabuto'], ['Kabutops']]],
    ['Mega Greninja ex', 'Frogadier', [['Frogadier'], ['Mega Greninja ex']]],
    ['Tauros', null, []],
    ['Loop A', 'Loop B', [['Loop B'], ['Loop A']]],
  ])('%s', (name, evolvesFrom, expected) => {
    expect(evolutionLine({ name, evolvesFrom }, LINKS)).toEqual(expected)
  })
})

describe('Pokémon on a card', () => {
  const NAMES = ['Charizard', 'Rotom', 'Kyurem ex', 'Pikachu', 'Zekrom', 'Moltres']
  it.each<[string, string[]]>([
    ['Charizard ex', ['Charizard']],
    ['Mega Charizard X ex', ['Charizard']],
    ["Team Rocket's Moltres ex", ['Moltres']],
    ["N's Zekrom", ['Zekrom']],
    ['Heat Rotom', ['Rotom']],
    ['Black Kyurem ex', ['Kyurem']],
    ['Teal Mask Ogerpon ex', ['Ogerpon']],
    ['Alolan Exeggutor ex', ['Exeggutor']],
    ['Genesect-EX', ['Genesect']],
    ['Pikachu with Grey Felt Hat', ['Pikachu']],
    ['Pikachu & Zekrom-GX', ['Pikachu', 'Zekrom']],
    ['Terapagos & Friends', ['Terapagos']],
    ['Castform Sunny Form', ['Castform']],
    ['Bloodmoon Ursaluna ex', ['Ursaluna']],
    // Names that only look like a form or an owner.
    ['Iron Moth', ['Iron Moth']],
    ["Farfetch'd", ["Farfetch'd"]],
    ['Mr. Mime', ['Mr. Mime']],
    ['Porygon-Z', ['Porygon-Z']],
    ['Meganium', ['Meganium']],
  ])('%s', (name, expected) => {
    expect(createPokemonFinder(NAMES)(name)).toEqual(expected)
  })
})
