export interface Job<T> {
  /** A second call joins the work that is already running. */
  run(): Promise<T>
  cancel(): void
  isRunning(): boolean
}

/** Long work that runs once at a time and can be cancelled. */
export function createJob<T>(work: (signal: AbortSignal) => Promise<T>): Job<T> {
  let running: { result: Promise<T>; abort: AbortController } | undefined
  return {
    run() {
      if (!running) {
        const abort = new AbortController()
        const result = work(abort.signal).finally(() => (running = undefined))
        running = { result, abort }
      }
      return running.result
    },
    cancel: () => running?.abort.abort(),
    isRunning: () => running !== undefined,
  }
}
