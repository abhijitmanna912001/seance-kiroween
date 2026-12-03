/**
 * TurnScope: the single owner of every timer and the abort signal of one
 * question. Framework-free, so it works in plain Node and Vitest.
 */
export interface TurnScope {
  /** Passed to fetch in the ask request. */
  readonly signal: AbortSignal
  /**
   * Registers a timer. After `cancel()` it schedules nothing and returns -1.
   */
  setTimeout(fn: () => void, ms: number): number
  /** Clears every registered timer (the path shared by skip and cancel). */
  clearTimers(): void
  /** Subscribes to skip. Returns an unsubscribe function. */
  onSkip(listener: () => void): () => void
  /** Clears timers, then notifies skip listeners once. Never aborts. */
  skip(): void
  /** Clears timers and aborts the signal. Idempotent. */
  cancel(): void
  readonly cancelled: boolean
  /** True once `skip()` has taken effect. Lets late stages honor a Skip. */
  readonly skipped: boolean
}

export function createTurnScope(): TurnScope {
  const controller = new AbortController()
  // Scope-issued timer id -> underlying handle (a number or a Node Timeout).
  const timers = new Map<number, ReturnType<typeof globalThis.setTimeout>>()
  const listeners = new Set<() => void>()
  let skipped = false
  let nextId = 1

  function clearTimers() {
    for (const handle of timers.values()) globalThis.clearTimeout(handle)
    timers.clear()
  }

  return {
    get signal() {
      return controller.signal
    },
    get cancelled() {
      return controller.signal.aborted
    },
    get skipped() {
      return skipped
    },
    setTimeout(fn, ms) {
      if (controller.signal.aborted) return -1
      const id = nextId++
      const handle = globalThis.setTimeout(() => {
        timers.delete(id)
        if (controller.signal.aborted) return
        fn()
      }, ms)
      timers.set(id, handle)
      return id
    },
    clearTimers,
    onSkip(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    skip() {
      if (skipped || controller.signal.aborted) return
      skipped = true
      clearTimers()
      for (const listener of [...listeners]) listener()
    },
    cancel() {
      if (controller.signal.aborted) return
      clearTimers()
      controller.abort()
    },
  }
}
