// Feature: ouija-board-behavior, Property 9: Stream completion without a done frame is always reported as failed
// **Validates: Requirements 6.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  initialStreamState,
  streamReducer,
  type StreamAction,
  type StreamState,
} from "@/lib/stream/live-exchange"

type Frame =
  | { type: "board"; answer: string }
  | { type: "chunk"; text: string }
  | { type: "done"; exchangeId: string }

const OPEN: StreamAction = {
  type: "open",
  question: "Who walks here?",
  spiritId: "spirit",
  spiritName: "Spirit",
}

const boardFrame = fc.record({
  type: fc.constant("board" as const),
  answer: fc.constantFrom("YES", "NO", "MAYBE", "GOODBYE", "A"),
})
const chunkFrame = fc.record({
  type: fc.constant("chunk" as const),
  text: fc.string({ maxLength: 12 }),
})
const doneFrame = fc.record({
  type: fc.constant("done" as const),
  exchangeId: fc.string({ minLength: 1, maxLength: 8 }),
})

/** Frames before the stream ends, with or without a board frame, no done. */
const framesWithoutDone = fc.array(fc.oneof(boardFrame, chunkFrame), {
  maxLength: 20,
})

/** Model of the stream-end rule in `ask()`: no done frame means "fail". */
function applyStream(frames: readonly Frame[]): StreamState {
  let state = streamReducer(initialStreamState, OPEN)
  let sawDone = false
  for (const frame of frames) {
    if (frame.type === "board") {
      state = streamReducer(state, { type: "board", answer: frame.answer })
    } else if (frame.type === "chunk") {
      state = streamReducer(state, { type: "reply-chunk", chunk: frame.text })
    } else {
      sawDone = true
      state = streamReducer(state, {
        type: "done",
        exchangeId: frame.exchangeId,
      })
    }
  }
  return sawDone ? state : streamReducer(state, { type: "fail" })
}

describe("Property 9: stream completion without a done frame fails", () => {
  it("clears the live exchange for any frames without done", () => {
    fc.assert(
      fc.property(framesWithoutDone, (frames) => {
        expect(applyStream(frames).live).toBeNull()
      })
    )
  })

  it("does not depend on whether a board frame was present", () => {
    fc.assert(
      fc.property(
        framesWithoutDone,
        boardFrame,
        fc.array(chunkFrame, { maxLength: 10 }),
        (frames, board, chunks) => {
          const withBoard = applyStream([board, ...chunks])
          const withoutBoard = applyStream(chunks)
          const arbitrary = applyStream(frames)
          expect(withBoard.live).toBeNull()
          expect(withoutBoard.live).toBeNull()
          expect(arbitrary.live).toBeNull()
        }
      )
    )
  })

  it("fail is a no-op once a done frame has been received", () => {
    fc.assert(
      fc.property(framesWithoutDone, doneFrame, (frames, done) => {
        let state = streamReducer(initialStreamState, OPEN)
        for (const frame of frames) {
          state = streamReducer(
            state,
            frame.type === "board"
              ? { type: "board", answer: frame.answer }
              : { type: "reply-chunk", chunk: frame.text }
          )
        }
        state = streamReducer(state, {
          type: "done",
          exchangeId: done.exchangeId,
        })
        expect(state.live?.phase).toBe("reconciling")
        const failed = streamReducer(state, { type: "fail" })
        expect(failed).toBe(state)
        expect(applyStream([...frames, done]).live).not.toBeNull()
      })
    )
  })
})
