import { periodOn } from '../core/legality'
import { addRuleChanges } from '../core/rotation'
import type { Format, FormatRules, RuleChange } from '../shared/legality'
import type { Databases } from './db/databases'
import { deleteRuleChange, listRuleChanges, saveRuleChange } from './db/formatOverrides'

/**
 * Joins the rules that come with the app and the user's own changes to them. `applyRuleSet` adds the
 * tournament rules in use.
 */
export function createFormatRules(
  user: Databases['user'],
  base: Format,
  today: () => string,
  applyRuleSet: (format: Format) => Format = (format) => format,
) {
  /** Without the tournament rules in use. */
  const getOfficial = () => addRuleChanges(base, listRuleChanges(user, base.id))
  const getFormat = () => applyRuleSet(getOfficial())

  /** `storedMarks` are the marks on the stored cards. */
  function describe(storedMarks: readonly string[]): FormatRules {
    const { name, periods } = getOfficial()
    const own = new Set(listRuleChanges(user, base.id).map(({ from }) => from))
    const date = today()
    const current = periodOn({ periods }, date)
    return {
      name,
      today: date,
      periods: periods.map((period) => ({
        ...period,
        own: own.has(period.from),
        official: own.has(period.from) ? findOverridden(period, period === current) : null,
        state: period === current ? 'current' : period.from > date ? 'coming' : 'past',
      })),
      marks: listMarks([...storedMarks, ...periods.flatMap(({ marks }) => marks)]),
    }
  }

  /**
   * The official marks that a change by the user overrides. A change after today only overrides
   * official rules that are still coming: replacing those of today is what a rotation does.
   */
  function findOverridden(change: RuleChange, isCurrent: boolean): string[] | null {
    const official = periodOn(base, change.from)
    if (!official || (!isCurrent && official.from <= today())) return null
    const isSame = [...official.marks].sort().join() === [...change.marks].sort().join()
    return isSame ? null : official.marks
  }

  /** The rules as they would be with one more change, and the date to check cards on. */
  function tryChange(change: RuleChange): { format: Format; date: string } {
    const others = listRuleChanges(user, base.id).filter(({ from }) => from !== change.from)
    return {
      format: applyRuleSet(addRuleChanges(base, [...others, change])),
      // A change in the past matters for today.
      date: change.from > today() ? change.from : today(),
    }
  }

  return {
    getFormat,
    getOfficial,
    describe,
    tryChange,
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
