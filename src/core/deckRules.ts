import type { DeckCard, DeckProblem } from '../shared/decks'
import { basicEnergyType, deckNameKey } from './cards/normalize'
import { countCards, DECK_SIZE } from './deck'

/** Cards with the same name, across all printings. */
export const MAX_SAME_NAME = 4
const MAX_ACE_SPEC = 1

/**
 * Checks the rules of GAME_RULES.md section 1 that apply to Standard. Empty when the deck can be
 * played. The rules for Radiant and Prism Star cards belong to Expanded.
 */
export function checkDeck(cards: readonly DeckCard[]): DeckProblem[] {
  return [
    ...checkSize(cards),
    ...checkBasicPokemon(cards),
    ...checkNames(cards),
    ...checkAceSpec(cards),
    ...checkLegality(cards),
  ]
}

function checkSize(cards: readonly DeckCard[]): DeckProblem[] {
  const extra = countCards(cards) - DECK_SIZE
  if (extra === 0) return []
  const amount = `${Math.abs(extra)} ${Math.abs(extra) === 1 ? 'card' : 'cards'}`
  const message = extra < 0 ? `Add ${amount}.` : `Remove ${amount}.`
  return [{ rule: 'size', message, cardIds: [] }]
}

function checkBasicPokemon(cards: readonly DeckCard[]): DeckProblem[] {
  // A missing card could be one. It already is a problem of its own.
  if (cards.some((card) => card.missing || (card.kind === 'Pokemon' && card.stage === 'Basic'))) {
    return []
  }
  return [{ rule: 'basic-pokemon', message: 'Add a Basic Pokémon.', cardIds: [] }]
}

function checkNames(cards: readonly DeckCard[]): DeckProblem[] {
  // Only the name is known of a missing card.
  const limited = cards.filter(
    (card) => card.kind !== 'Basic Energy' && !(card.missing && basicEnergyType(card.name)),
  )
  return groupBy(limited, (card) => deckNameKey(card.name))
    .filter((group) => countCards(group) > MAX_SAME_NAME)
    .map((group) => ({
      rule: 'same-name',
      message: `${countCards(group)} cards named ${group[0]!.name} (limit ${MAX_SAME_NAME}).`,
      cardIds: group.map((card) => card.id),
    }))
}

function checkAceSpec(cards: readonly DeckCard[]): DeckProblem[] {
  const found = cards.filter((card) => card.tags.includes('ACE SPEC'))
  const count = countCards(found)
  if (count <= MAX_ACE_SPEC) return []
  const names = [...new Set(found.map((card) => card.name))].join(', ')
  return [
    {
      rule: 'ace-spec',
      message: `${count} ACE SPEC cards (limit ${MAX_ACE_SPEC}): ${names}.`,
      cardIds: found.map((card) => card.id),
    },
  ]
}

/** One problem per reason, because a rotation can affect many cards at once. */
function checkLegality(cards: readonly DeckCard[]): DeckProblem[] {
  const refused = cards.filter((card) => card.legality.status !== 'legal')
  return groupBy(refused, (card) => card.legality.reason).map((group) => ({
    rule: 'legality',
    message: `${group[0]!.legality.reason}: ${group.map(describeCard).join(', ')}.`,
    cardIds: group.map((card) => card.id),
  }))
}

export const describeCard = (card: Pick<DeckCard, 'name' | 'setCode' | 'setName' | 'number'>) =>
  `${card.name} ${card.setCode ?? card.setName} ${card.number}`

function groupBy(
  cards: readonly DeckCard[],
  key: (card: DeckCard) => string,
): [DeckCard, ...DeckCard[]][] {
  const groups = new Map<string, [DeckCard, ...DeckCard[]]>()
  for (const card of cards) {
    const group = groups.get(key(card))
    if (group) group.push(card)
    else groups.set(key(card), [card])
  }
  return [...groups.values()]
}
