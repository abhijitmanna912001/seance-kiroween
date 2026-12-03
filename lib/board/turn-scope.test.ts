import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createTurnScope } from "@/lib/board/turn-scope"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("createTurnScope", () => {
  it("fires timers when not cancelled", () => {
    const scope = createTurnScope()
    const a = vi.fn()
    const b = vi.fn()
    scope.setTimeout(a, 100)
    scope.setTimeout(b, 200)

    vi.advanceTimersByTime(99)
    expect(a).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(b).toHaveBeenCalledTimes(1)
  })

  it("returns distinct ids for registered timers", () => {
    const scope = createTurnScope()
    const first = scope.setTimeout(() => {}, 10)
    const second = scope.setTimeout(() => {}, 10)
    expect(first).not.toBe(second)
    expect(first).not.toBe(-1)
  })

  it("removes a timer after it fires", () => {
    const scope = createTurnScope()
    scope.setTimeout(() => {}, 50)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(50)
    expect(vi.getTimerCount()).toBe(0)
  })

  it("clearTimers prevents pending callbacks", () => {
    const scope = createTurnScope()
    const fn = vi.fn()
    scope.setTimeout(fn, 100)
    scope.setTimeout(fn, 200)
    scope.clearTimers()
    expect(vi.getTimerCount()).toBe(0)

    vi.advanceTimersByTime(1000)
    expect(fn).not.toHaveBeenCalled()
    expect(scope.cancelled).toBe(false)
  })

  it("cancel aborts the signal and sets cancelled", () => {
    const scope = createTurnScope()
    const fn = vi.fn()
    scope.setTimeout(fn, 100)
    expect(scope.cancelled).toBe(false)
    expect(scope.signal.aborted).toBe(false)

    scope.cancel()

    expect(scope.cancelled).toBe(true)
    expect(scope.signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(fn).not.toHaveBeenCalled()
  })

  it("cancel is idempotent", () => {
    const scope = createTurnScope()
    const onAbort = vi.fn()
    scope.signal.addEventListener("abort", onAbort)

    scope.cancel()
    expect(() => scope.cancel()).not.toThrow()

    expect(scope.cancelled).toBe(true)
    expect(onAbort).toHaveBeenCalledTimes(1)
  })

  it("setTimeout after cancel returns -1 and registers nothing", () => {
    const scope = createTurnScope()
    scope.cancel()
    const fn = vi.fn()

    expect(scope.setTimeout(fn, 10)).toBe(-1)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(fn).not.toHaveBeenCalled()
  })

  it("skip clears timers and notifies listeners without aborting", () => {
    const scope = createTurnScope()
    const timer = vi.fn()
    const listener = vi.fn()
    scope.setTimeout(timer, 100)
    scope.onSkip(listener)

    scope.skip()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(timer).not.toHaveBeenCalled()
    expect(scope.signal.aborted).toBe(false)
    expect(scope.cancelled).toBe(false)
  })

  it("skip notifies exactly once across repeated calls", () => {
    const scope = createTurnScope()
    const listener = vi.fn()
    scope.onSkip(listener)

    scope.skip()
    scope.skip()
    scope.skip()

    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("onSkip unsubscribe stops notification", () => {
    const scope = createTurnScope()
    const kept = vi.fn()
    const removed = vi.fn()
    scope.onSkip(kept)
    const unsubscribe = scope.onSkip(removed)

    unsubscribe()
    scope.skip()

    expect(removed).not.toHaveBeenCalled()
    expect(kept).toHaveBeenCalledTimes(1)
  })
})
