/** Delay between streamed chunks, in milliseconds. Tests mock this to 0. */
export const REVEAL_DELAY_MS = 35

/**
 * Resolves after `ms` milliseconds, or immediately when `signal` aborts.
 * Resolves immediately for a delay of 0 or less, without creating a timer.
 * Never rejects: callers check `signal.aborted` afterwards.
 */
export function pause(
  signal: AbortSignal,
  ms: number = REVEAL_DELAY_MS
): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve()
  return new Promise<void>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    signal.addEventListener("abort", onAbort, { once: true })
  })
}
