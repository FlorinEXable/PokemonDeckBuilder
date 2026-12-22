import type { z } from 'zod'

export interface HttpOptions {
  fetch?: typeof fetch
  signal?: AbortSignal
  retryDelayMs?: number
}

const ATTEMPTS = 3
const TIMEOUT_MS = 30_000

class PermanentError extends Error {}

/** Downloads JSON and checks its shape. Temporary network and server failures are retried. */
export async function getJson<T>(
  url: string,
  schema: z.ZodType<T>,
  options: HttpOptions,
  init: RequestInit = {},
): Promise<T> {
  const { fetch: request = fetch, signal, retryDelayMs = 1_000 } = options
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted()
    try {
      const timeout = AbortSignal.timeout(TIMEOUT_MS)
      const response = await request(url, {
        ...init,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      if (!response.ok) {
        const message = `${url} answered with status ${response.status}`
        const temporary = response.status >= 500 || response.status === 429
        throw temporary ? new Error(message) : new PermanentError(message)
      }
      const parsed = schema.safeParse(await response.json())
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        throw new PermanentError(
          `${url} sent unexpected data at ${issue?.path.join('.')}: ${issue?.message}`,
        )
      }
      return parsed.data
    } catch (error) {
      if (signal?.aborted || error instanceof PermanentError || attempt === ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt))
    }
  }
}

/** Like Promise.all over `items`, with a limit on how many run at once. */
export async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  let failed = false
  const worker = async () => {
    while (next < items.length && !failed) {
      const index = next++
      try {
        results[index] = await run(items[index]!)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
