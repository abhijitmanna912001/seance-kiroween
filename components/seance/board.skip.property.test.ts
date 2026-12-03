// Feature: ouija-board-behavior, Property 19: Skip finishes cleanly, once, and without aborting
// **Validates: Requirements 15.9, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.14, 16.15, 16.16, 17.11**
import fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import {
  createBoardSequenceDriver,
  type BoardActuator,
} from "@/lib/board/driver"
import { splitRevealWords } from "@/lib/board/reveal"
import { completeWordCount, startRevealLoop } from "@/lib/board/reveal-schedule"
import { HESITATION_MAX_MS, HESITATION_MIN_MS } from "@/lib/board/timing"
import { createTurnScope } from "@/lib/board/turn-scope"

type Call =
  | { type: "hesitate"; durationMs: number }
  | { type: "moveTo"; x: number; y: number; durationMs?: number }
  | { type: "glow"; key: string; durationMs?: number }
  | { type: "driftOff" }

const CATALOG_WORDS = Object.values(ANSWER_LISTS).flatMap((lists) =>
  Object.values(lists).flat()
)
const answerArb = fc.constantFrom("YES", "NO", "GOODBYE", ...CATALOG_WORDS)
const wordArb = fc.stringMatching(/^[a-z]{1,9}$/)
const textArb = fc
  .array(wordArb, { minLength: 1, maxLength: 30 })
  .chain((words) =>
    fc.constantFrom("", " ").map((tail) => words.join(" ") + tail)
  )
const scenarioArb = fc.record({
  answer: answerArb,
  reducedMotion: fc.boolean(),
  hesitationMs: fc.integer({ min: HESITATION_MIN_MS, max: HESITATION_MAX_MS }),
  text: textArb,
  /** The reply is still streaming when Skip fires, and ends right after. */
  streaming: fc.boolean(),
  /** Skip with nothing playing. */
  skipBeforePlay: fc.boolean(),
  skipAtMs: fc.oneof(
    fc.constant(0),
    fc.integer({ min: 0, max: 25_000 }),
    fc.constant(60_000)
  ),
})
type Scenario = {
  answer: string
  reducedMotion: boolean
  hesitationMs: number
  text: string
  streaming: boolean
  skipBeforePlay: boolean
  skipAtMs: number
}

/** The board without the DOM: real driver, real reveal loop, real scope. */
function createHarness(scenario: Scenario, streaming: boolean) {
  const scope = createTurnScope()
  const calls: Call[] = []
  const actuator: BoardActuator = {
    hesitate: (durationMs) => calls.push({ type: "hesitate", durationMs }),
    moveTo: (p, durationMs) =>
      calls.push({ type: "moveTo", x: p.x, y: p.y, durationMs }),
    glow: (key, durationMs) => calls.push({ type: "glow", key, durationMs }),
    driftOff: () => calls.push({ type: "driftOff" }),
  }
  const driver = createBoardSequenceDriver(actuator)

  // Stand-in for the in-flight ask request tied to the scope's signal.
  const aborts: Event[] = []
  scope.signal.addEventListener("abort", (event) => aborts.push(event))

  // Reveal state, as PoeticReveal holds it.
  const reveal = {
    text: streaming
      ? scenario.text.split(/\s+/u).slice(0, 1).join(" ")
      : scenario.text,
    complete: !streaming,
    revealedCount: 0,
    revealAll: scope.skipped,
    canStart: false,
  }
  const log = { finished: 0, reveal: [] as number[], skipNotified: 0 }
  function visible() {
    if (!reveal.canStart) return 0
    const count = completeWordCount(reveal.text, reveal.complete)
    return Math.min(reveal.revealAll ? count : reveal.revealedCount, count)
  }
  function revealDone() {
    return (
      reveal.canStart &&
      reveal.complete &&
      visible() >= splitRevealWords(reveal.text).length
    )
  }

  // Wiring exactly as ouija-board.tsx does.
  scope.onSkip(driver.settle)
  scope.onSkip(() => {
    reveal.revealAll = true
  })
  scope.onSkip(() => {
    log.skipNotified += 1
  })
  driver.onFinished(() => {
    log.finished += 1
    reveal.canStart = true
    startRevealLoop({
      scope,
      reducedMotion: scenario.reducedMotion,
      getLatest: () => ({ text: reveal.text, complete: reveal.complete }),
      onReveal: (count) => {
        reveal.revealedCount = count
        log.reveal.push(count)
      },
    })
  })

  function play() {
    driver.play(scenario.answer, {
      reducedMotion: scenario.reducedMotion,
      scope,
      hesitationMs: scenario.hesitationMs,
    })
  }
  function ofType<T extends Call["type"]>(type: T) {
    return calls.filter((c): c is Extract<Call, { type: T }> => c.type === type)
  }
  return {
    scope,
    driver,
    calls,
    aborts,
    reveal,
    log,
    visible,
    revealDone,
    play,
    ofType,
  }
}

describe("Property 19: Skip finishes cleanly, once, and without aborting", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("holds for random answers, reveals and skip times", () => {
    fc.assert(
      fc.property(scenarioArb, (scenario) => {
        vi.clearAllTimers()

        // Natural finish, the reference state.
        const natural = createHarness(scenario, false)
        natural.play()
        vi.advanceTimersByTime(120_000)
        const naturalMoves = natural.ofType("moveTo")
        const naturalGlows = natural.ofType("glow")
        expect(natural.driver.isFinished()).toBe(true)
        expect(natural.revealDone()).toBe(true)
        natural.scope.cancel()
        vi.clearAllTimers()

        const h = createHarness(scenario, scenario.streaming)
        if (!scenario.skipBeforePlay) {
          h.play()
          vi.advanceTimersByTime(scenario.skipAtMs)
        }
        const callsBefore = h.calls.length
        const wasFinished = h.driver.isFinished()
        const finishedBefore = h.log.finished

        h.scope.skip()

        // Nothing scheduled before the Skip fires afterwards, and nothing new.
        expect(vi.getTimerCount()).toBe(0)
        const settleCalls = h.calls.slice(callsBefore)
        expect(
          settleCalls.filter((c) => c.type === "moveTo").length
        ).toBeLessThanOrEqual(1)
        expect(
          settleCalls.filter((c) => c.type === "glow").length
        ).toBeLessThanOrEqual(1)
        for (const call of settleCalls) {
          if (call.type === "moveTo") expect(call.durationMs).toBe(0)
          expect(["moveTo", "glow", "driftOff"]).toContain(call.type)
        }

        const snapshot = {
          calls: h.calls.length,
          reveal: h.log.reveal.length,
          finished: h.log.finished,
          visible: h.visible(),
        }

        // Skip never aborts the request.
        expect(h.scope.signal.aborted).toBe(false)
        expect(h.scope.cancelled).toBe(false)
        expect(h.aborts).toHaveLength(0)

        if (scenario.skipBeforePlay) {
          // Harmless with nothing playing.
          expect(h.calls).toHaveLength(0)
          expect(h.driver.isFinished()).toBe(false)
          expect(h.log.finished).toBe(0)
        } else {
          // Final state equals a natural finish.
          expect(h.driver.isFinished()).toBe(true)
          expect(h.log.finished).toBe(1)
          expect(finishedBefore + (wasFinished ? 0 : 1)).toBe(1)
          const lastMove = h.ofType("moveTo").at(-1)
          expect([lastMove?.x, lastMove?.y]).toEqual([
            naturalMoves.at(-1)?.x,
            naturalMoves.at(-1)?.y,
          ])
          expect(h.ofType("glow").at(-1)?.key).toBe(naturalGlows.at(-1)?.key)
          if (wasFinished)
            expect(
              settleCalls.filter((c) => c.type !== "driftOff")
            ).toHaveLength(0)
          else {
            expect(settleCalls.filter((c) => c.type === "moveTo")).toHaveLength(
              1
            )
            expect(settleCalls.filter((c) => c.type === "glow")).toHaveLength(1)
          }
          // GOODBYE drifts off at once, exactly once.
          expect(h.ofType("driftOff")).toHaveLength(
            scenario.answer === "GOODBYE" ? 1 : 0
          )
          // Words that were complete are all shown; the rest follow at once.
          expect(h.visible()).toBe(
            completeWordCount(h.reveal.text, h.reveal.complete)
          )
        }

        // The stream continues: the rest of the reply shows immediately.
        h.reveal.text = scenario.text
        h.reveal.complete = true
        if (!scenario.skipBeforePlay) {
          expect(h.visible()).toBe(splitRevealWords(scenario.text).length)
          expect(h.revealDone()).toBe(true)
        }
        expect(vi.getTimerCount()).toBe(0)

        // A second Skip changes nothing.
        const visibleBefore = h.visible()
        const notified = h.log.skipNotified
        h.scope.skip()
        expect(h.calls).toHaveLength(snapshot.calls)
        expect(h.log.finished).toBe(snapshot.finished)
        expect(h.log.skipNotified).toBe(notified)
        expect(h.visible()).toBe(visibleBefore)
        expect(vi.getTimerCount()).toBe(0)

        // Nothing fires later.
        vi.advanceTimersByTime(120_000)
        expect(h.calls).toHaveLength(snapshot.calls)
        expect(h.log.reveal).toHaveLength(snapshot.reveal)
        expect(h.log.finished).toBe(snapshot.finished)
        expect(h.visible()).toBe(visibleBefore)
        expect(h.scope.signal.aborted).toBe(false)
        expect(h.aborts).toHaveLength(0)

        h.scope.cancel()
        expect(h.aborts).toHaveLength(1)
        vi.clearAllTimers()
      }),
      { numRuns: 25 }
    )
  })

  it("settles a sequence that is mid-flight without waiting", () => {
    const h = createHarness(
      {
        answer: "GOODBYE",
        reducedMotion: false,
        hesitationMs: 800,
        text: "the dark waits",
        streaming: false,
        skipBeforePlay: false,
        skipAtMs: 0,
      },
      false
    )
    h.play()
    h.scope.skip()
    expect(h.ofType("driftOff")).toHaveLength(1)
    expect(h.ofType("moveTo")).toHaveLength(1)
    expect(h.ofType("moveTo")[0].durationMs).toBe(0)
    expect(h.scope.signal.aborted).toBe(false)
    h.scope.cancel()
  })
})
