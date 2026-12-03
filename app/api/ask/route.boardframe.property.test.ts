// Feature: ouija-board-behavior, Property 7: Exactly one Board_Frame precedes the first chunk frame of each segment
// **Validates: Requirements 6.2, 6.3**
import fc from "fast-check"
import { describe, expect, it, vi } from "vitest"

const cookieState = vi.hoisted(() => ({ sessionId: "" as string }))

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "seance_session" ? { value: cookieState.sessionId } : undefined,
  }),
}))

// "use cache" and next/cache are not available outside the Next runtime.
vi.mock("@/lib/spirits/cached-catalog", async () => {
  const { SPIRITS } = await import("@/lib/spirits/catalog")
  return {
    getSpirit: async (id: string) => SPIRITS.find((s) => s.id === id),
    getSpirits: async () => SPIRITS,
  }
})

// No real sleeps between chunks.
vi.mock("@/lib/stream/pacing", () => ({
  REVEAL_DELAY_MS: 0,
  pause: () => Promise.resolve(),
}))

import { POST } from "@/app/api/ask/route"
import { isValidBoardAnswer, selectBoardAnswer } from "@/lib/board/answer"
import { sessionStore } from "@/lib/session/store"
import { SPIRITS } from "@/lib/spirits/catalog"
import { decodeFrames, type StreamFrame } from "@/lib/stream/frames"

const spiritId = fc.constantFrom(...SPIRITS.map((s) => s.id))

const question = fc
  .oneof(
    fc.constantFrom(
      "Will I be happy?",
      "Is anyone here?",
      "Can't you stay?",
      "Is it dangerous?",
      "Where is the house?",
      "When will it end?",
      "Who are you?"
    ),
    fc.string({ minLength: 1, maxLength: 280 })
  )
  .map((q) => (q.trim().length === 0 ? "Who are you?" : q))
  .filter((q) => q.trim().length <= 280)

const previousAnswer = fc.constantFrom("YES", "NO", "BEWARE", "CELLAR", "SOON")

// Exchanges already recorded: 0-8 leaves the session open after this
// exchange, 9 makes this exchange the one that brings the veil to 0.
const priorCount = fc.integer({ min: 0, max: 9 })

async function ask(q: string): Promise<StreamFrame[]> {
  const response = await POST(
    new Request("http://localhost/api/ask", {
      method: "POST",
      body: JSON.stringify({ question: q }),
    })
  )
  expect(response.status).toBe(200)
  const text = await response.text()
  const { frames, rest } = decodeFrames(text)
  expect(rest).toBe("")
  return frames
}

describe("ask route Board_Frames", () => {
  it("emits exactly one Board_Frame before the first chunk of each segment", async () => {
    await fc.assert(
      fc.asyncProperty(
        spiritId,
        question,
        priorCount,
        previousAnswer,
        async (id, q, count, previous) => {
          const session = sessionStore.create(id)
          cookieState.sessionId = session.id
          for (let i = 0; i < count; i++) {
            sessionStore.recordExchange(session.id, {
              question: `earlier ${i}`,
              reply: "earlier",
              boardAnswer: i === count - 1 ? previous : "BEWARE",
            })
          }
          const expectedFirst = selectBoardAnswer({
            spiritId: id,
            question: q.trim(),
            exchangeCount: count,
            sessionStatus: "open",
            previousBoardAnswer: count > 0 ? previous : null,
            isClosingExchange: false,
          })
          const closes = count === 9

          const frames = await ask(q)
          const types = frames.map((f) =>
            f.type === "chunk" ? `chunk:${f.segment}` : f.type
          )

          const boards = frames.filter((f) => f.type === "board")
          expect(boards).toHaveLength(closes ? 2 : 1)
          expect(types[0]).toBe("board")
          expect(boards[0].answer).toBe(expectedFirst)
          expect(isValidBoardAnswer(boards[0].answer)).toBe(true)

          const doneIndex = types.indexOf("done")
          expect(doneIndex).toBeGreaterThan(1)
          expect(types.filter((t) => t === "done")).toHaveLength(1)
          // Between the first board frame and done: only reply chunks.
          expect(
            types.slice(1, doneIndex).every((t) => t === "chunk:reply")
          ).toBe(true)
          expect(doneIndex).toBeGreaterThan(1)

          const done = frames[doneIndex]
          expect(done.type === "done" && done.closing).toBe(closes)

          const after = types.slice(doneIndex + 1)
          if (!closes) {
            expect(after).toEqual([])
          } else {
            expect(after[0]).toBe("board")
            const second = frames[doneIndex + 1]
            expect(second.type === "board" && second.answer).toBe("GOODBYE")
            expect(after.slice(1).length).toBeGreaterThan(0)
            expect(after.slice(1).every((t) => t === "chunk:final")).toBe(true)
          }
        }
      ),
      { numRuns: 25 }
    )
  })
})
