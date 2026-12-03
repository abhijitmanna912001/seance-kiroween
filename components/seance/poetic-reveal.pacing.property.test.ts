// Feature: ouija-board-behavior, Property 13: Poetic_Reveal pacing is independent of chunk arrival timing and never leaks early
// **Validates: Requirements 10.1, 10.2, 10.5, 10.6, 10.8, 10.9, 10.10, 10.13, 17.9**
import * as fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { splitRevealWords } from "@/lib/board/reveal"
import {
  completeWordCount,
  nextRevealStep,
  REVEAL_POLL_MS,
} from "@/lib/board/reveal-schedule"
import { computeRevealTiming } from "@/lib/board/timing"
import { createTurnScope } from "@/lib/board/turn-scope"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

type Run = {
  /** Start time of each revealed word, relative to the fake clock origin. */
  starts: number[]
  /** Words shown at each reveal (prefix of the final words, in order). */
  shown: string[][]
  /** Time the reveal chain was armed (canStart && a complete word exists). */
  armedAt: number
}

/**
 * Mirrors the effect in `components/seance/poetic-reveal.tsx` line for line:
 * the same `nextRevealStep` loop on `scope.setTimeout` with a running
 * `elapsed`, reading the latest text through a ref-like object. Chunks arrive
 * at `arrivals[i]` ms; the board finishes (canStart) at `canStartAt`.
 */
function simulate(
  chunks: string[],
  arrivals: number[],
  canStartAt: number,
  reducedMotion: boolean
): Run {
  const scope = createTurnScope()
  const t0 = Date.now()
  const latest = { text: "", complete: false }
  let canStart = false
  let armed = false
  let armedAt = -1
  const starts: number[] = []
  const shown: string[][] = []

  function maybeArm() {
    if (armed || !canStart) return
    if (completeWordCount(latest.text, latest.complete) <= 0) return
    armed = true
    armedAt = Date.now() - t0
    let revealed = 0
    let elapsed = 0
    function step() {
      const { text, complete } = latest
      const next = nextRevealStep(
        text,
        complete,
        revealed,
        reducedMotion,
        elapsed
      )
      if (next.kind === "done") return
      if (next.kind === "reveal") {
        revealed += 1
        starts.push(Date.now() - t0)
        shown.push(
          splitRevealWords(latest.text).slice(
            0,
            Math.min(revealed, completeWordCount(text, complete))
          )
        )
      }
      elapsed += next.delayMs
      scope.setTimeout(step, next.delayMs)
    }
    step()
  }

  chunks.forEach((chunk, i) => {
    scope.setTimeout(() => {
      latest.text += chunk
      latest.complete = i === chunks.length - 1
      maybeArm()
    }, arrivals[i])
  })
  scope.setTimeout(() => {
    canStart = true
    maybeArm()
  }, canStartAt)

  vi.advanceTimersByTime(60_000)
  scope.cancel()
  return { starts, shown, armedAt }
}

const wordArb = fc
  .array(fc.constantFrom(..."abcdefgxyz"), { minLength: 1, maxLength: 8 })
  .map((cs) => cs.join(""))

const scenarioArb = fc
  .record({
    words: fc.array(wordArb, { minLength: 1, maxLength: 70 }),
    cuts: fc.array(fc.nat(), { maxLength: 8 }),
    times: fc.array(fc.integer({ min: 0, max: 4000 }), {
      minLength: 9,
      maxLength: 9,
    }),
    canStartAt: fc.integer({ min: 0, max: 4000 }),
    reducedMotion: fc.boolean(),
  })
  .map(({ words, cuts, times, canStartAt, reducedMotion }) => {
    const text = words.join(" ")
    const points = [
      ...new Set(cuts.map((c) => c % (text.length + 1)).filter((c) => c > 0)),
    ]
      .filter((c) => c < text.length)
      .sort((a, b) => a - b)
    const bounds = [0, ...points, text.length]
    const chunks = bounds.slice(1).map((end, i) => text.slice(bounds[i], end))
    const arrivals = times.slice(0, chunks.length).sort((a, b) => a - b)
    return { words, text, chunks, arrivals, canStartAt, reducedMotion }
  })

describe("Poetic_Reveal pacing (Property 13)", () => {
  it("is independent of chunk arrival and never leaks early", () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        // Fresh TurnScope per run, created inside simulate and cancelled there.
        const run = simulate(
          s.chunks,
          s.arrivals,
          s.canStartAt,
          s.reducedMotion
        )
        const baseline = simulate([s.text], [0], s.canStartAt, s.reducedMotion)

        const n = s.words.length
        const { revealIntervalMs: f } = computeRevealTiming(n, s.reducedMotion)
        const lastArrival = s.arrivals[s.arrivals.length - 1]

        // Timers fire on whole milliseconds, so a fractional interval drifts
        // by under 1 ms per step; allow `n` ms in total.
        const tol = n

        // Every word is revealed exactly once, in order, complete, never early.
        expect(run.starts).toHaveLength(n)
        expect(baseline.starts).toHaveLength(n)
        run.shown.forEach((words, i) => {
          expect(words).toEqual(s.words.slice(0, i + 1))
        })
        for (const t of run.starts)
          expect(t).toBeGreaterThanOrEqual(s.canStartAt)
        expect(run.starts[0]).toBe(run.armedAt)
        run.starts.forEach((t, k) =>
          expect(t - run.armedAt).toBeGreaterThanOrEqual(k * f - tol)
        )

        // Baseline: all text known before the board finishes.
        baseline.starts.forEach((t, k) =>
          expect(Math.abs(t - s.canStartAt - k * f)).toBeLessThanOrEqual(tol)
        )

        // Whenever every word is complete before its scheduled start, the
        // schedule (and so the revealed set at every instant) is identical.
        if (lastArrival <= run.armedAt + Math.max(0, f - REVEAL_POLL_MS)) {
          run.starts.forEach((t, k) => {
            const diff =
              t - run.armedAt - (baseline.starts[k] - baseline.armedAt)
            expect(Math.abs(diff)).toBeLessThanOrEqual(tol)
          })
          const count = (xs: number[], origin: number, t: number) =>
            xs.filter((x) => x - origin <= t).length
          for (let t = 0; t <= 9000; t += 250) {
            const base = count(baseline.starts, baseline.armedAt, t)
            expect(count(run.starts, run.armedAt, t - tol)).toBeLessThanOrEqual(
              base
            )
            expect(
              count(run.starts, run.armedAt, t + tol)
            ).toBeGreaterThanOrEqual(base)
          }
        }
      }),
      { numRuns: 25 }
    )
  })
})
