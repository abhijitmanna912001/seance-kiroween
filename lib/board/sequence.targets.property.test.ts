// Feature: ouija-board-behavior, Property 11: Board_Answer targets are defined and the sequence respects the 8 s cap
// **Validates: Requirements 7.1, 7.2, 7.3, 8.5, 8.6, 8.11, 8.12, 8.13, 8.14, 8.15, 8.16, 8.17, 17.6, 17.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { selectBoardAnswer } from "@/lib/board/answer"
import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import { BOARD_SLOTS, letterToPosition } from "@/lib/board/layout"
import { buildSequence } from "@/lib/board/sequence"
import {
  BOARD_ANSWER_MAX_MS,
  DWELL_MS,
  GLIDE_MS,
  HESITATION_MAX_MS,
  HESITATION_MIN_MS,
  MIN_DWELL_MS,
  MIN_GLIDE_MS,
  MIN_WORD_PAUSE_MS,
  REDUCED_DWELL_MS,
  WORD_PAUSE_MS,
  computeSequenceTiming,
} from "@/lib/board/timing"

const KNOWN_IDS = Object.keys(ANSWER_LISTS)
const SINGLE_TARGETS = ["YES", "NO", "GOODBYE"]
const SLOT_KEYS = new Set(BOARD_SLOTS.map((slot) => slot.key))

const catalogAnswers = [
  ...Object.values(ANSWER_LISTS).flatMap((lists) =>
    Object.values(lists).flat()
  ),
  ...SINGLE_TARGETS,
]

const spiritIdArb = fc.oneof(
  fc.constantFrom(...KNOWN_IDS),
  fc.string({ maxLength: 20 }),
  fc.constantFrom("", "unknown", "__proto__", "constructor")
)

const questionArb = fc.oneof(
  fc.string({ maxLength: 120 }),
  fc.string({ unit: "grapheme", maxLength: 60 }),
  fc
    .tuple(
      fc.constantFrom("will", "is", "where", "when", "who", "danger", "why"),
      fc.string({ maxLength: 40 })
    )
    .map(([w, rest]) => `${w} ${rest}`)
)

const previousArb = fc.oneof(
  fc.constant(null),
  fc.constantFrom(...catalogAnswers),
  fc.string({ maxLength: 20 })
)

const selectedAnswerArb = fc
  .tuple(
    spiritIdArb,
    questionArb,
    fc.nat({ max: 1000 }),
    fc.constantFrom("open", "closing", "closed"),
    previousArb,
    fc.boolean()
  )
  .map(
    ([
      spiritId,
      question,
      exchangeCount,
      sessionStatus,
      previousBoardAnswer,
      isClosingExchange,
    ]) =>
      selectBoardAnswer({
        spiritId,
        question,
        exchangeCount,
        sessionStatus,
        previousBoardAnswer,
        isClosingExchange,
      })
  )

const answerArb = fc.oneof(
  selectedAnswerArb,
  fc.constantFrom(...catalogAnswers)
)

const hesitationArb = fc.oneof(
  fc.double({
    min: HESITATION_MIN_MS,
    max: HESITATION_MAX_MS,
    noNaN: true,
  }),
  fc.integer({ min: HESITATION_MIN_MS, max: HESITATION_MAX_MS }),
  fc.constantFrom(HESITATION_MIN_MS, HESITATION_MAX_MS),
  // Out of range values, which the design says are clamped.
  fc.double({ noNaN: true }),
  fc.integer({ min: -5000, max: 20000 })
)

const AT_MS_EPSILON = 1e-6

function targetsOf(answer: string): string[] {
  return SINGLE_TARGETS.includes(answer)
    ? [answer]
    : Array.from(answer).filter((c) => c !== " ")
}

describe("Property 11: Board_Answer targets are defined and the sequence respects the 8 s cap", () => {
  it("every non-space character (or whole word) maps to a board slot", () => {
    fc.assert(
      fc.property(answerArb, (answer) => {
        if (SINGLE_TARGETS.includes(answer)) {
          expect(letterToPosition(answer).kind).toBe("slot")
          return
        }
        for (const c of answer) {
          if (c === " ") continue
          expect(letterToPosition(c).kind).toBe("slot")
        }
      })
    )
  })

  it("covers every catalog entry and the single-target words", () => {
    for (const answer of catalogAnswers) {
      for (const target of targetsOf(answer)) {
        expect(letterToPosition(target).kind).toBe("slot")
      }
    }
  })

  it("keeps timing within the cap, floors and nominal values", () => {
    fc.assert(
      fc.property(
        answerArb,
        fc.boolean(),
        hesitationArb,
        (answer, reducedMotion, hesitationMs) => {
          const t = computeSequenceTiming(answer, {
            reducedMotion,
            hesitationMs,
          })

          expect(Number.isFinite(t.totalMs)).toBe(true)
          expect(t.totalMs).toBeLessThanOrEqual(BOARD_ANSWER_MAX_MS)

          if (reducedMotion) {
            expect(t.glideMs).toBe(0)
            expect(t.dwellMs).toBe(REDUCED_DWELL_MS)
            expect(t.wordPauseMs).toBe(REDUCED_DWELL_MS)
            expect(t.hesitationMs).toBe(0)
          } else {
            expect(t.glideMs).toBeGreaterThanOrEqual(MIN_GLIDE_MS)
            expect(t.dwellMs).toBeGreaterThanOrEqual(MIN_DWELL_MS)
            expect(t.wordPauseMs).toBeGreaterThanOrEqual(MIN_WORD_PAUSE_MS)
            expect(t.glideMs).toBeLessThanOrEqual(GLIDE_MS)
            expect(t.dwellMs).toBeLessThanOrEqual(DWELL_MS)
            expect(t.wordPauseMs).toBeLessThanOrEqual(WORD_PAUSE_MS)
            expect(t.hesitationMs).toBeGreaterThanOrEqual(0)
            expect(t.hesitationMs).toBeLessThanOrEqual(HESITATION_MAX_MS)
          }
        }
      )
    )
  })

  it("builds a glide/dwell pair per target, a pause per space, and rest at totalMs", () => {
    fc.assert(
      fc.property(
        answerArb,
        fc.boolean(),
        hesitationArb,
        (answer, reducedMotion, hesitationMs) => {
          const options = { reducedMotion, hesitationMs }
          const timing = computeSequenceTiming(answer, options)
          const events = buildSequence(answer, options)

          const glides = events.filter((e) => e.kind === "glide")
          const dwells = events.filter((e) => e.kind === "dwell")
          const pauses = events.filter((e) => e.kind === "wordPause")
          const hesitations = events.filter((e) => e.kind === "hesitate")
          const targets = targetsOf(answer)
          const spaces = SINGLE_TARGETS.includes(answer)
            ? 0
            : Array.from(answer).filter((c) => c === " ").length

          expect(glides.map((e) => e.target)).toEqual(
            targets.map((t) => (letterToPosition(t).kind === "slot" ? t : ""))
          )
          expect(dwells.map((e) => e.target)).toEqual(
            glides.map((e) => e.target)
          )
          for (const e of [...glides, ...dwells]) {
            expect(SLOT_KEYS.has(e.target)).toBe(true)
          }
          expect(pauses).toHaveLength(spaces)

          if (reducedMotion) {
            expect(hesitations).toHaveLength(0)
            for (const e of glides) expect(e.durationMs).toBe(0)
          } else {
            expect(hesitations).toHaveLength(1)
            expect(events[0].kind).toBe("hesitate")
          }

          const last = events[events.length - 1]
          expect(last.kind).toBe("rest")
          expect(last.atMs).toBe(timing.totalMs)
          expect(last.atMs).toBeLessThanOrEqual(BOARD_ANSWER_MAX_MS)

          for (const e of events) {
            expect(e.atMs).toBeGreaterThanOrEqual(0)
            if (e.kind !== "rest") {
              expect(e.atMs + e.durationMs).toBeLessThanOrEqual(
                last.atMs + AT_MS_EPSILON
              )
            }
          }
        }
      )
    )
  })
})
