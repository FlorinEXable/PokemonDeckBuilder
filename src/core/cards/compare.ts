/** Enough of a stored card to notice that it changed. */
export interface CardVersion {
  id: string
  name: string
  hash: string
}

export interface CardChange {
  id: string
  name: string
  kind: 'added' | 'changed' | 'removed'
}

const MINIMUM_SHARE = 0.95

/**
 * Lists what an update changes. Throws when so many stored cards would disappear that the
 * download is more likely to be wrong than the stored data.
 */
export function compareCards(
  before: readonly CardVersion[],
  after: readonly CardVersion[],
): CardChange[] {
  const old = new Map(before.map((card) => [card.id, card]))
  const changes: CardChange[] = []
  for (const { id, name, hash } of after) {
    const previous = old.get(id)
    old.delete(id)
    if (!previous) changes.push({ id, name, kind: 'added' })
    else if (previous.hash !== hash) changes.push({ id, name, kind: 'changed' })
  }
  if (old.size > before.length * (1 - MINIMUM_SHARE)) {
    throw new Error(
      `The download is missing ${old.size} of the ${before.length} cards you already have. ` +
        'If this keeps happening, close the app, delete cards.db from its data folder and ' +
        'download the cards again. Your own data is in another file.',
    )
  }
  for (const { id, name } of old.values()) changes.push({ id, name, kind: 'removed' })
  return changes
}
