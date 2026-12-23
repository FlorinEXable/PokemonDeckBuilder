import type { z } from 'zod'

export interface HttpOptions {
  fetch?: typeof fetch
  signal?: AbortSignal
  retryDelayMs?: number
}

const ATTEMPTS = 3
const TIMEOUT_MS = 30_000

/** The server answered, but not with something usable. Asking again would not help. */
export class PermanentError extends Error {}

/** Downloads JSON and checks its shape. */
export async function getJson<T>(
  url: string,
  schema: z.ZodType<T>,
  options: HttpOptions,
  init: RequestInit = {},
): Promise<T> {
  return download(url, options, init, async (response) => {
    if (!response.ok) throw statusError(url, response)
    const parsed = schema.safeParse(await response.json())
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new PermanentError(
        `${url} sent unexpected data at ${issue?.path.join('.')}: ${issue?.message}`,
      )
    }
    return parsed.data
  })
}

/** Downloads a file. Null means that it does not exist. */
export async function getBytes(url: string, options: HttpOptions): Promise<Uint8Array | null> {
  return download(url, options, {}, async (response) => {
    if (response.status === 404) return null
    if (!response.ok) throw statusError(url, response)
    return new Uint8Array(await response.arrayBuffer())
  })
}

function statusError(url: string, { status }: Response): Error {
  const message = `${url} answered with status ${status}`
  const temporary = status >= 500 || status === 429
  return temporary ? new Error(message) : new PermanentError(message)
}

/** Temporary network and server failures are retried. */
async function download<T>(
  url: string,
  options: HttpOptions,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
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
      return await read(response)
    } catch (error) {
      if (signal?.aborted || error instanceof PermanentError) throw error
      if (attempt === ATTEMPTS) throw isConnectionError(error) ? unreachable(url, error) : error
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * attempt))
    }
  }
}

/** Fetch reports a lost connection as a TypeError. */
function isConnectionError(error: unknown): boolean {
  return error instanceof Error && ['TypeError', 'TimeoutError'].includes(error.name)
}

function unreachable(url: string, cause: unknown): Error {
  const { host } = new URL(url)
  return new Error(`Could not reach ${host}. Check your internet connection.`, { cause })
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
