import { describe, expect, it } from "vitest"

import {
  BOARD_ANSWER_MAX_MS,
  DWELL_MS,
  GLIDE_MS,
  HESITATION_MAX_MS,
  HESITATION_MIN_MS,
  MAX_REVEAL_DURATION_MS,
  MIN_DWELL_MS,
  MIN_GLIDE_MS,
  MIN_WORD_PAUSE_MS,
  REDUCED_DWELL_MS,
  REDUCED_REVEAL_DURATION_MS,
  WORD_FADE_DURATION_MS,
  WORD_INTERVAL_MS,
  WORD_PAUSE_MS,
  computeSequenceTiming,
} from "@/lib/board/timing"

const normal = { reducedMotion: false, hesitationMs: 1200 }

describe("timing constants", () => {
  it("uses the nominal glide and dwell (Req 8.2, 8.3)", () => {
    expect(GLIDE_MS).toBe(900)
    expect(DWELL_MS).toBe(700)
  })

  it("keeps hesitation in 600..1200 and word pause above dwell (Req 8.4)", () => {
    expect(HESITATION_MIN_MS).toBe(600)
    expect(HESITATION_MAX_MS).toBe(1200)
    expect(WORD_PAUSE_MS).toBeGreaterThan(DWELL_MS)
  })

  it("sets the reveal constants (Req 8.8, 8.9)", () => {
    expect(WORD_INTERVAL_MS).toBe(280)
    expect(WORD_FADE_DURATION_MS).toBe(600)
    expect(MAX_REVEAL_DURATION_MS).toBe(8000)
    expect(REDUCED_REVEAL_DURATION_MS).toBe(500)
    expect(REDUCED_REVEAL_DURATION_MS).toBeLessThanOrEqual(1000)
  })

  it("sets the cap and the scaling floors (Req 8.5, 8.13)", () => {
    expect(BOARD_ANSWER_MAX_MS).toBe(8000)
    expect(MIN_GLIDE_MS).toBe(250)
    expect(MIN_DWELL_MS).toBe(200)
    expect(MIN_WORD_PAUSE_MS).toBe(300)
  })

  it("sets the reduced-motion dwell (Req 8.16)", () => {
    expect(REDUCED_DWELL_MS).toBe(150)
  })
})

describe("computeSequenceTiming worked examples", () => {
  it.each(["YES", "NO", "GOODBYE"])("%s totals 2800 ms", (answer) => {
    expect(computeSequenceTiming(answer, normal)).toEqual({
      glideMs: 900,
      dwellMs: 700,
      wordPauseMs: 1100,
      hesitationMs: 1200,
      totalMs: 2800,
    })
  })

  it("4 letters use nominal values, total 7600 ms (Req 8.11)", () => {
    const t = computeSequenceTiming("ABCD", normal)
    expect(t.glideMs).toBe(900)
    expect(t.dwellMs).toBe(700)
    expect(t.hesitationMs).toBe(1200)
    expect(t.totalMs).toBe(7600)
  })

  it("5 letters scale to glide 765 and dwell 595, total 8000 ms (Req 8.12)", () => {
    const t = computeSequenceTiming("ABCDE", normal)
    expect(t.glideMs).toBe(765)
    expect(t.dwellMs).toBe(595)
    expect(t.hesitationMs).toBe(1200)
    expect(t.totalMs).toBe(8000)
  })

  it("12 letters in one word: glide 318, dwell 247, total 7980 ms", () => {
    const t = computeSequenceTiming("ABCDEFGHIJKL", normal)
    expect(t.glideMs).toBe(318)
    expect(t.dwellMs).toBe(247)
    expect(t.hesitationMs).toBe(1200)
    expect(t.totalMs).toBe(7980)
  })

  it("two words with 11 letters (6+5) follow the design formula", () => {
    // nominal = 11 * 1600 + 1100 = 18700; s = (8000 - 1200) / 18700
    const s = (8000 - 1200) / 18700
    const glide = Math.max(250, Math.floor(900 * s))
    const dwell = Math.max(200, Math.floor(700 * s))
    const pause = Math.max(300, Math.floor(1100 * s))
    const t = computeSequenceTiming("ABCDEF GHIJK", normal)
    expect(t.glideMs).toBe(glide)
    expect(t.dwellMs).toBe(dwell)
    expect(t.wordPauseMs).toBe(pause)
    expect(t.hesitationMs).toBe(1200)
    expect(t.totalMs).toBe(1200 + 11 * (glide + dwell) + pause)
    expect(t.totalMs).toBeLessThanOrEqual(8000)
  })

  it("treats a NaN hesitation like 0", () => {
    const withNaN = computeSequenceTiming("YES", {
      reducedMotion: false,
      hesitationMs: NaN,
    })
    const withZero = computeSequenceTiming("YES", {
      reducedMotion: false,
      hesitationMs: 0,
    })
    expect(withNaN).toEqual(withZero)
    expect(Number.isFinite(withNaN.totalMs)).toBe(true)
    expect(withNaN.totalMs).toBeLessThanOrEqual(8000)
  })

  it("reduced motion has no hesitation and no glide (Req 8.16)", () => {
    const t = computeSequenceTiming("ABCDEF GHIJK", {
      reducedMotion: true,
      hesitationMs: 1200,
    })
    expect(t.hesitationMs).toBe(0)
    expect(t.glideMs).toBe(0)
    expect(t.dwellMs).toBe(150)
    expect(t.wordPauseMs).toBe(150)
    expect(t.totalMs).toBe(11 * 150 + 150)
    expect(t.totalMs).toBeLessThanOrEqual(8000)
  })
})
