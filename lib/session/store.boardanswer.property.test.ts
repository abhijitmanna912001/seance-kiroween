// Feature: ouija-board-behavior, Property 15: Recording a Board_Answer round-trips through the Session_Store
// **Validates: Requirements 11.2, 11.6**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import { MAX_EXCHANGES, sessionStore } from "@/lib/session/store"

const catalogWords = Object.values(ANSWER_LISTS).flatMap((lists) =>
  Object.values(lists).flat()
)

const boardAnswerArb = fc.oneof(
  fc.constantFrom("YES", "NO", "GOODBYE"),
  fc.constantFrom(...catalogWords)
)

const turnArb = fc.record({
  question: fc.string({ minLength: 1, maxLength: 200 }),
  reply: fc.string({ maxLength: 400 }),
  boardAnswer: boardAnswerArb,
})

const spiritIdArb = fc.constantFrom(...Object.keys(ANSWER_LISTS))

describe("Property 15: store round-trip of boardAnswer", () => {
  it("stores boardAnswer on the Exchange and reads it back from the session", () => {
    fc.assert(
      fc.property(spiritIdArb, turnArb, (spiritId, turn) => {
        const session = sessionStore.create(spiritId)
        try {
          const exchange = sessionStore.recordExchange(session.id, turn)
          expect(exchange).not.toBeNull()
          expect(exchange?.boardAnswer).toBe(turn.boardAnswer)

          const stored = sessionStore.get(session.id)?.exchanges.at(-1)
          expect(stored?.boardAnswer).toBe(turn.boardAnswer)
          expect(stored).toBe(exchange)

          // Unrelated fields are unchanged by the call.
          expect(stored?.question).toBe(turn.question)
          expect(stored?.reply).toBe(turn.reply)
          expect(stored?.spiritId).toBe(spiritId)
          const after = sessionStore.get(session.id)
          expect(after?.spiritId).toBe(spiritId)
          expect(after?.exchangeCount).toBe(1)
          expect(after?.exchanges).toHaveLength(1)
        } finally {
          sessionStore.remove(session.id)
        }
      })
    )
  })

  it("keeps each Exchange's own boardAnswer in order, including past the cap", () => {
    fc.assert(
      fc.property(
        spiritIdArb,
        fc.array(turnArb, { minLength: 1, maxLength: 8 }),
        fc.boolean(),
        (spiritId, turns, pastCap) => {
          const session = sessionStore.create(spiritId)
          try {
            // The veil closes a session after 10 exchanges, long before the
            // 50-exchange cap. Push the live session's count far negative so
            // it stays open and the real recordExchange path crosses the cap.
            if (pastCap) session.exchangeCount = -1000
            // Fill the session with filler exchanges so the cap is exceeded.
            const filler = pastCap ? MAX_EXCHANGES : 0
            const all = [
              ...Array.from({ length: filler }, (_, i) => ({
                question: `filler ${i}`,
                reply: "...",
                boardAnswer: "YES",
              })),
              ...turns,
            ]
            let recorded = 0
            for (const turn of all) {
              // Stop once the session closes; further records return null.
              const exchange = sessionStore.recordExchange(session.id, turn)
              if (!exchange) break
              recorded += 1
              expect(exchange.boardAnswer).toBe(turn.boardAnswer)
              expect(
                sessionStore.get(session.id)?.exchanges.at(-1)?.boardAnswer
              ).toBe(turn.boardAnswer)
            }

            const stored = sessionStore.get(session.id)?.exchanges ?? []
            const expected = all
              .slice(0, recorded)
              .slice(-MAX_EXCHANGES)
              .map((t) => t.boardAnswer)
            expect(stored.map((e) => e.boardAnswer)).toEqual(expected)
            expect(stored.length).toBeLessThanOrEqual(MAX_EXCHANGES)
            if (pastCap) {
              expect(recorded).toBe(all.length)
              expect(stored).toHaveLength(MAX_EXCHANGES)
            }
          } finally {
            sessionStore.remove(session.id)
          }
        }
      )
    )
  })
})
