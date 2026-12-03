// Feature: ouija-board-behavior, Property 12: Reveal timing is always bounded and consistent with the formula
// **Validates: Requirements 8.8, 8.9, 8.10, 10.3, 10.4, 10.7, 17.8**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  MAX_REVEAL_DURATION_MS,
  REDUCED_REVEAL_DURATION_MS,
  WORD_FADE_DURATION_MS,
  WORD_INTERVAL_MS,
  computeRevealTiming,
} from "@/lib/board/timing"

const wordCounts = fc.oneof(
  fc.constant(0),
  fc.constant(1),
  fc.constant(2),
  fc.integer({ min: 0, max: 40 }),
  fc.integer({ min: 0, max: 100_000 })
)

describe("Property 12: reveal timing bounds and formula", () => {
  it("pins the constants required by Requirements 8.8 and 8.9", () => {
    expect(WORD_INTERVAL_MS).toBe(280)
    expect(WORD_FADE_DURATION_MS).toBe(600)
    expect(MAX_REVEAL_DURATION_MS).toBe(8000)
    expect(REDUCED_REVEAL_DURATION_MS).toBe(500)
    expect(REDUCED_REVEAL_DURATION_MS).toBeLessThanOrEqual(1000)
  })

  it("keeps the interval and duration bounded and matches the formula", () => {
    fc.assert(
      fc.property(wordCounts, fc.boolean(), (n, reducedMotion) => {
        const { revealIntervalMs, revealDurationMs } = computeRevealTiming(
          n,
          reducedMotion
        )

        // Bounds
        expect(revealIntervalMs).toBeLessThanOrEqual(WORD_INTERVAL_MS)
        expect(revealIntervalMs).toBeGreaterThanOrEqual(0)
        expect(revealDurationMs).toBeGreaterThanOrEqual(0)
        expect(revealDurationMs).toBeLessThanOrEqual(MAX_REVEAL_DURATION_MS)
        if (reducedMotion) {
          expect(revealDurationMs).toBeLessThanOrEqual(
            REDUCED_REVEAL_DURATION_MS
          )
        }

        if (reducedMotion) {
          // Divided evenly across n words, no fade component.
          if (n === 0) {
            expect(revealDurationMs).toBe(0)
          } else {
            expect(revealDurationMs).toBe(REDUCED_REVEAL_DURATION_MS)
            expect(revealIntervalMs).toBeCloseTo(Math.min(280, 500 / n), 9)
          }
          return
        }

        // Normal motion: Requirement 10.3 formula.
        if (n === 0) {
          expect(revealIntervalMs).toBe(280)
          expect(revealDurationMs).toBe(0)
        } else if (n === 1) {
          expect(revealIntervalMs).toBe(280)
          expect(revealDurationMs).toBe(600)
        } else {
          const expectedInterval = Math.min(280, (8000 - 600) / (n - 1))
          expect(revealIntervalMs).toBeCloseTo(expectedInterval, 9)
          expect(revealDurationMs).toBeCloseTo(
            (n - 1) * expectedInterval + 600,
            6
          )
          // Relation between interval, word count and duration.
          expect(revealDurationMs).toBeCloseTo(
            (n - 1) * revealIntervalMs + WORD_FADE_DURATION_MS,
            6
          )
        }
      }),
      {
        // Regression: (n - 1) * interval + 600 rounded above 8000.
        examples: [
          [7049, false],
          [12231, false],
          [44940, false],
        ],
      }
    )
  })
})
