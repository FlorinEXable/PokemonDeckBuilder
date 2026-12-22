import { periodOn } from '../core/legality'
import { addRuleChanges } from '../core/rotation'
import type { Format, FormatRules, RuleChange } from '../shared/legality'
import type { Databases } from './db/databases'
import { deleteRuleChange, listRuleChanges, saveRuleChange } from './db/formatOverrides'

/** Joins the rules that come with the app and the user's own changes to them. */
export function createFormatRules(user: Databases['user'], base: Format, today: () => string) {
  const getFormat = () => addRuleChanges(base, listRuleChanges(user, base.id))

  /** `storedMarks` are the marks on the stored cards. */
  function describe(storedMarks: readonly string[]): FormatRules {
    const { name, periods } = getFormat()
    const own = new Set(listRuleChanges(user, base.id).map(({ from }) => from))
    const date = today()
    const current = periodOn({ periods }, date)
    return {
      name,
      today: date,
      periods: periods.map((period) => ({
        ...period,
        own: own.has(period.from),
        state: period === current ? 'current' : period.from > date ? 'coming' : 'past',
      })),
      marks: listMarks([...storedMarks, ...periods.flatMap(({ marks }) => marks)]),
    }
  }

  return {
    getFormat,
    describe,
    /** The rules as they would be with one more change. */
    getFormatWith: (change: RuleChange) =>
      addRuleChanges(base, [
        ...listRuleChanges(user, base.id).filter(({ from }) => from !== change.from),
        change,
      ]),
    save: (change: RuleChange) => saveRuleChange(user, base.id, change),
    remove: (from: string) => deleteRuleChange(user, base.id, from),
  }
}

/** Ends with the letter after the last known one, because the next mark can be announced early. */
function listMarks(known: readonly string[]): string[] {
  const marks = [...new Set(known.filter((mark) => /^[A-Z]$/.test(mark)))].sort()
  const last = marks.at(-1)
  if (last && last < 'Z') marks.push(String.fromCharCode(last.charCodeAt(0) + 1))
  return marks
}
