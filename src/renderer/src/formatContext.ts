import { createContext, useCallback, useEffect, useState } from 'react'
import type { RuleSet } from '../../shared/ruleSets'

export const STANDARD = 'Standard'

/** The name of the rules that the legality of every card follows now. */
export const FormatContext = createContext(STANDARD)

export type RuleSets = ReturnType<typeof useRuleSets>

/** The user's own tournament rules. `onChange` is called when the legality of cards can be different. */
export function useRuleSets(onChange: () => void) {
  const [list, setList] = useState<RuleSet[]>([])
  const [error, setError] = useState<string>()

  const load = useCallback(
    () => window.api.listRuleSets().then(setList, (reason: unknown) => setError(String(reason))),
    [],
  )
  useEffect(() => {
    void load()
  }, [load])

  /** Returns whether it succeeded. */
  const run = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      try {
        await action()
        setError(undefined)
        await load()
        onChange()
        return true
      } catch (reason) {
        setError(String(reason))
        return false
      }
    },
    [load, onChange],
  )
  const choose = (id: number | null) => run(() => window.api.chooseRuleSet(id))

  return { list, error, run, choose }
}
