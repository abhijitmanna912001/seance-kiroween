import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { startRevealLoop } from "@/lib/board/reveal-schedule"
import { createTurnScope } from "@/lib/board/turn-scope"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe("startRevealLoop", () => {
  it("does nothing on a cancelled scope", () => {
    const scope = createTurnScope()
    scope.cancel()
    const onReveal = vi.fn()
    const stop = startRevealLoop({
      scope,
      reducedMotion: false,
      getLatest: () => ({ text: "one two three", complete: true }),
      onReveal,
    })
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60_000)
    expect(onReveal).not.toHaveBeenCalled()
    stop()
  })

  it("reveals words on a live scope", () => {
    const scope = createTurnScope()
    const onReveal = vi.fn()
    startRevealLoop({
      scope,
      reducedMotion: false,
      getLatest: () => ({ text: "one two three", complete: true }),
      onReveal,
    })
    vi.advanceTimersByTime(60_000)
    expect(onReveal).toHaveBeenLastCalledWith(3)
  })
})
