import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createBoardSequenceDriver,
  type BoardActuator,
} from "@/lib/board/driver"
import { letterToPosition } from "@/lib/board/layout"
import {
  DWELL_MS,
  GLIDE_MS,
  GOODBYE_HOLD_MS,
  REDUCED_DWELL_MS,
  WORD_PAUSE_MS,
} from "@/lib/board/timing"
import { createTurnScope } from "@/lib/board/turn-scope"

const HESITATION = 800
const STEP = GLIDE_MS + DWELL_MS

type Call =
  | { type: "hesitate"; durationMs: number }
  | { type: "moveTo"; x: number; y: number; durationMs?: number }
  | { type: "glow"; key: string; durationMs?: number }
  | { type: "driftOff" }

function setup() {
  const calls: Call[] = []
  const actuator: BoardActuator = {
    hesitate: (durationMs) => calls.push({ type: "hesitate", durationMs }),
    moveTo: (p, durationMs) =>
      calls.push({ type: "moveTo", x: p.x, y: p.y, durationMs }),
    glow: (key, durationMs) => calls.push({ type: "glow", key, durationMs }),
    driftOff: () => calls.push({ type: "driftOff" }),
  }
  const driver = createBoardSequenceDriver(actuator)
  const scope = createTurnScope()
  const finished = vi.fn()
  driver.onFinished(finished)
  const of = (type: Call["type"]) => calls.filter((c) => c.type === type)
  return { driver, scope, calls, finished, of }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe("board sequence driver", () => {
  it("maps hesitate, glide, dwell and rest for a word", () => {
    const { driver, scope, calls, finished } = setup()
    driver.play("HI", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(0)
    expect(calls).toEqual([{ type: "hesitate", durationMs: HESITATION }])

    vi.advanceTimersByTime(HESITATION)
    const h = letterToPosition("H")
    expect(calls[1]).toEqual({
      type: "moveTo",
      x: h.x,
      y: h.y,
      durationMs: GLIDE_MS,
    })
    expect(calls).toHaveLength(2)

    vi.advanceTimersByTime(GLIDE_MS)
    expect(calls[2]).toEqual({ type: "glow", key: "H", durationMs: DWELL_MS })

    vi.advanceTimersByTime(DWELL_MS)
    expect(calls[3]).toMatchObject({ type: "moveTo", durationMs: GLIDE_MS })
    expect(finished).not.toHaveBeenCalled()

    vi.advanceTimersByTime(STEP)
    expect(calls[4]).toEqual({ type: "glow", key: "I", durationMs: DWELL_MS })
    expect(driver.isFinished()).toBe(true)
    expect(finished).toHaveBeenCalledTimes(1)
    expect(calls.some((c) => c.type === "driftOff")).toBe(false)
  })

  it("makes no actuator call for a word pause", () => {
    const { driver, scope, calls } = setup()
    driver.play("A B", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(HESITATION + STEP)
    const before = calls.length
    vi.advanceTimersByTime(WORD_PAUSE_MS - 1)
    expect(calls).toHaveLength(before)
    vi.advanceTimersByTime(1)
    expect(calls).toHaveLength(before + 1)
    expect(calls.at(-1)).toMatchObject({ type: "moveTo" })
  })

  it("drifts off after GOODBYE_HOLD_MS for GOODBYE", () => {
    const { driver, scope, of, finished } = setup()
    driver.play("GOODBYE", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(HESITATION + STEP)
    expect(finished).toHaveBeenCalledTimes(1)
    expect(of("driftOff")).toHaveLength(0)
    vi.advanceTimersByTime(GOODBYE_HOLD_MS - 1)
    expect(of("driftOff")).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(of("driftOff")).toHaveLength(1)
  })

  it("settle makes one moveTo with duration 0, one glow and one finish", () => {
    const { driver, scope, calls, of, finished } = setup()
    driver.play("HELLO", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(HESITATION + 10)
    calls.length = 0

    scope.onSkip(driver.settle)
    scope.skip()

    expect(of("moveTo")).toEqual([
      { type: "moveTo", ...pos("O"), durationMs: 0 },
    ])
    expect(of("glow")).toHaveLength(1)
    expect(of("glow")[0]).toMatchObject({ key: "O" })
    expect(finished).toHaveBeenCalledTimes(1)
    expect(driver.isFinished()).toBe(true)

    // Timers cleared by skip never fire, and a second settle is a no-op.
    const count = calls.length
    driver.settle()
    scope.skip()
    vi.advanceTimersByTime(20_000)
    expect(calls).toHaveLength(count)
    expect(finished).toHaveBeenCalledTimes(1)
    expect(scope.cancelled).toBe(false)
  })

  it("settle ignores pending timers even when called directly", () => {
    const { driver, scope, calls, of, finished } = setup()
    driver.play("NO", { reducedMotion: false, scope, hesitationMs: HESITATION })
    driver.settle()
    calls.length = 0
    vi.advanceTimersByTime(20_000)
    expect(calls).toHaveLength(0)
    expect(of("moveTo")).toHaveLength(0)
    expect(finished).toHaveBeenCalledTimes(1)
  })

  it("settle for GOODBYE drifts off immediately, once", () => {
    const { driver, scope, of } = setup()
    driver.play("GOODBYE", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    scope.onSkip(driver.settle)
    scope.skip()
    expect(of("driftOff")).toHaveLength(1)
    vi.advanceTimersByTime(20_000)
    driver.settle()
    expect(of("driftOff")).toHaveLength(1)
  })

  it("settle during the goodbye hold drifts off immediately", () => {
    const { driver, scope, of } = setup()
    driver.play("GOODBYE", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(HESITATION + STEP)
    expect(of("driftOff")).toHaveLength(0)
    scope.onSkip(driver.settle)
    scope.skip() // clears the hold timer
    expect(of("driftOff")).toHaveLength(1)
    expect(of("moveTo")).toHaveLength(1) // only the natural glide
    expect(of("glow")).toHaveLength(1)
  })

  it("settle before any play does nothing", () => {
    const { driver, calls, finished } = setup()
    driver.settle()
    expect(calls).toHaveLength(0)
    expect(finished).not.toHaveBeenCalled()
    expect(driver.isFinished()).toBe(false)
  })

  it("a new play cancels the running sequence", () => {
    const { driver, scope, calls, of, finished } = setup()
    driver.play("ABCD", {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(HESITATION + STEP + 10)
    calls.length = 0
    driver.play("Z", { reducedMotion: false, scope, hesitationMs: HESITATION })
    expect(driver.isFinished()).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(of("glow").map((c) => (c as { key: string }).key)).toEqual(["Z"])
    expect(of("moveTo")).toHaveLength(1)
    expect(finished).toHaveBeenCalledTimes(1)
  })

  it("reduced motion has no hesitate and zero-duration glides", () => {
    const { driver, scope, calls, of, finished } = setup()
    driver.play("YES", {
      reducedMotion: true,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(REDUCED_DWELL_MS)
    expect(of("hesitate")).toHaveLength(0)
    expect(calls).toEqual([
      { type: "moveTo", ...pos("YES"), durationMs: 0 },
      { type: "glow", key: "YES", durationMs: REDUCED_DWELL_MS },
    ])
    expect(finished).toHaveBeenCalledTimes(1)
  })

  it("only moves to targets derived from the Board_Answer", () => {
    const { driver, scope, of } = setup()
    const answer = "OAK ROOM"
    driver.play(answer, {
      reducedMotion: false,
      scope,
      hesitationMs: HESITATION,
    })
    vi.advanceTimersByTime(60_000)
    const expected = Array.from(answer)
      .filter((c) => c !== " ")
      .map((c) => letterToPosition(c))
      .map(({ x, y }) => ({ x, y }))
    const moves = of("moveTo").map((c) => {
      const m = c as { x: number; y: number }
      return { x: m.x, y: m.y }
    })
    expect(moves).toEqual(expected)
  })

  it("uses the injected sampler when no fixed hesitation is given", () => {
    const calls: number[] = []
    const driver = createBoardSequenceDriver(
      {
        hesitate: (ms) => calls.push(ms),
        moveTo: () => {},
        glow: () => {},
        driftOff: () => {},
      },
      { sampleHesitationMs: () => 900 }
    )
    driver.play("NO", { reducedMotion: false, scope: createTurnScope() })
    vi.advanceTimersByTime(0)
    expect(calls).toEqual([900])
  })

  it("reports finish to late subscribers and supports unsubscribe", () => {
    const { driver, scope } = setup()
    driver.play("NO", { reducedMotion: false, scope, hesitationMs: HESITATION })
    const early = vi.fn()
    const off = driver.onFinished(early)
    off()
    vi.advanceTimersByTime(60_000)
    expect(early).not.toHaveBeenCalled()
    const late = vi.fn()
    driver.onFinished(late)
    expect(late).toHaveBeenCalledTimes(1)
  })
})

function pos(key: string) {
  const p = letterToPosition(key)
  return { x: p.x, y: p.y }
}

describe("cancelled scope", () => {
  it("play on a cancelled scope does nothing and schedules no timers", () => {
    const { driver, scope, calls, finished } = setup()
    scope.cancel()
    driver.play("HI", { reducedMotion: false, scope, hesitationMs: HESITATION })
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60_000)
    expect(calls).toEqual([])
    expect(finished).not.toHaveBeenCalled()
    expect(driver.isFinished()).toBe(false)
  })

  it("settle after the scope was cancelled mid-sequence does nothing", () => {
    const { driver, scope, calls, finished } = setup()
    driver.play("HI", { reducedMotion: false, scope, hesitationMs: HESITATION })
    vi.advanceTimersByTime(0)
    const before = calls.length
    scope.cancel()
    driver.settle()
    vi.advanceTimersByTime(60_000)
    expect(calls).toHaveLength(before)
    expect(finished).not.toHaveBeenCalled()
  })
})
