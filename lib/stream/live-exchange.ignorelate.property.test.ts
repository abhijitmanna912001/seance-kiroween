// Feature: ouija-board-behavior, Property 10: A Board_Frame after the first chunk frame of the same segment is ignored
// **Validates: Requirements 6.7**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  initialStreamState,
  streamReducer,
  type StreamAction,
  type StreamState,
} from "@/lib/stream/live-exchange"

const OPEN: StreamAction = {
  type: "open",
  question: "Who walks here?",
  spiritId: "spirit",
  spiritName: "Spirit",
}

function run(
  actions: readonly StreamAction[],
  from: StreamState = initialStreamState
): StreamState {
  return actions.reduce(streamReducer, from)
}

const answer = fc.constantFrom("YES", "NO", "MAYBE", "GOODBYE", "A", "")
const nonGoodbye = fc.constantFrom("YES", "NO", "MAYBE", "goodbye", "A", "")
const exchangeId = fc.string({ minLength: 1, maxLength: 8 })
const nonEmptyChunk = fc.string({ minLength: 1, maxLength: 12 })
const anyChunk = fc.string({ maxLength: 12 })

const boardAction = answer.map((a): StreamAction => ({
  type: "board",
  answer: a,
}))
const replyChunkAction = anyChunk.map((chunk): StreamAction => ({
  type: "reply-chunk",
  chunk,
}))
/** Arbitrary streaming-phase traffic (no open, done or fail). */
const streamingTraffic = fc.array(fc.oneof(boardAction, replyChunkAction), {
  maxLength: 12,
})
const firstReplyChunk = nonEmptyChunk.map((chunk): StreamAction => ({
  type: "reply-chunk",
  chunk,
}))

const finalBoardAction = answer.map((a): StreamAction => ({
  type: "final-board",
  answer: a,
}))
const finalChunkAction = anyChunk.map((chunk): StreamAction => ({
  type: "final-chunk",
  chunk,
}))
const firstFinalChunk = nonEmptyChunk.map((chunk): StreamAction => ({
  type: "final-chunk",
  chunk,
}))

describe("Property 10: late Board_Frames are ignored", () => {
  describe("reply segment", () => {
    it("ignores a board action after a non-empty reply-chunk", () => {
      fc.assert(
        fc.property(
          streamingTraffic,
          firstReplyChunk,
          streamingTraffic,
          answer,
          (before, chunk, between, late) => {
            const state = run([OPEN, ...before, chunk, ...between])
            const next = streamReducer(state, { type: "board", answer: late })
            expect(next).toBe(state)
            expect(next.live?.boardAnswer).toBe(state.live?.boardAnswer)
          }
        )
      )
    })

    it("ignores a board action after done (reconciling)", () => {
      fc.assert(
        fc.property(
          streamingTraffic,
          exchangeId,
          answer,
          (traffic, id, late) => {
            const state = run([
              OPEN,
              ...traffic,
              { type: "done", exchangeId: id },
            ])
            expect(state.live?.phase).toBe("reconciling")
            const next = streamReducer(state, { type: "board", answer: late })
            expect(next).toBe(state)
            expect(next.live?.boardAnswer).toBe(state.live?.boardAnswer)
          }
        )
      )
    })

    it("ignores a second board action after an accepted one", () => {
      fc.assert(
        fc.property(answer, answer, (first, second) => {
          const state = run([OPEN, { type: "board", answer: first }])
          expect(state.live?.boardAnswer).toBe(first)
          const next = streamReducer(state, { type: "board", answer: second })
          expect(next).toBe(state)
          expect(next.live?.boardAnswer).toBe(first)
        })
      )
    })

    it("accepts a board action before any chunk while streaming, once", () => {
      fc.assert(
        fc.property(answer, answer, (first, second) => {
          const opened = run([OPEN])
          expect(opened.live?.boardAnswer).toBeNull()
          const accepted = streamReducer(opened, {
            type: "board",
            answer: first,
          })
          expect(accepted.live?.boardAnswer).toBe(first)
          const again = streamReducer(accepted, {
            type: "board",
            answer: second,
          })
          expect(again.live?.boardAnswer).toBe(first)
        })
      )
    })
  })

  describe("final segment", () => {
    it("ignores a final-board action after a non-empty final-chunk", () => {
      fc.assert(
        fc.property(
          fc.array(fc.oneof(finalBoardAction, finalChunkAction), {
            maxLength: 12,
          }),
          firstFinalChunk,
          fc.array(fc.oneof(finalBoardAction, finalChunkAction), {
            maxLength: 12,
          }),
          answer,
          (before, chunk, between, late) => {
            const state = run([...before, chunk, ...between])
            const next = streamReducer(state, {
              type: "final-board",
              answer: late,
            })
            expect(next).toBe(state)
            expect(next.finalBoardAnswer).toBe(state.finalBoardAnswer)
          }
        )
      )
    })

    it("ignores a final-board action whose answer is not GOODBYE", () => {
      fc.assert(
        fc.property(
          fc.array(finalChunkAction, { maxLength: 6 }),
          nonGoodbye,
          (chunks, bad) => {
            const state = run(chunks)
            const next = streamReducer(state, {
              type: "final-board",
              answer: bad,
            })
            expect(next).toBe(state)
            expect(next.finalBoardAnswer).toBeNull()
          }
        )
      )
    })

    it("ignores a second final-board action after an accepted one", () => {
      fc.assert(
        fc.property(answer, (second) => {
          const state = run([{ type: "final-board", answer: "GOODBYE" }])
          expect(state.finalBoardAnswer).toBe("GOODBYE")
          const next = streamReducer(state, {
            type: "final-board",
            answer: second,
          })
          expect(next).toBe(state)
          expect(next.finalBoardAnswer).toBe("GOODBYE")
        })
      )
    })

    it("accepts GOODBYE after done with no final chunk yet (done-boundary rule)", () => {
      fc.assert(
        fc.property(
          streamingTraffic,
          exchangeId,
          fc.boolean(),
          (traffic, id, reconcile) => {
            const done = run([
              OPEN,
              ...traffic,
              { type: "done", exchangeId: id },
            ])
            expect(done.live?.phase).toBe("reconciling")
            const base = reconcile
              ? streamReducer(done, { type: "reconciled", recordedIds: [id] })
              : done
            expect(base.live === null).toBe(reconcile)
            expect(base.finalText).toBe("")
            const next = streamReducer(base, {
              type: "final-board",
              answer: "GOODBYE",
            })
            expect(next.finalBoardAnswer).toBe("GOODBYE")
          }
        )
      )
    })
  })
})
