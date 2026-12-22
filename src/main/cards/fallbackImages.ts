import { numberKey } from '../../core/cards/normalize'

/**
 * The only module that knows the fallback for pictures, images.scrydex.com. It is used only for
 * sets with an `imageSource`: its numbers can differ from ours, which would give a wrong picture
 * unless `imageNumbers` translates them.
 */
const BASE = 'https://images.scrydex.com/pokemon'

/** Answered with the same card back as every card this source does not have. */
export const NO_SUCH_CARD_URL = `${BASE}/svp-99999/large`

export function fallbackImageUrl(sourceSetId: string, number: string): string {
  return `${BASE}/${sourceSetId}-${encodeURIComponent(numberKey(number))}/large`
}
