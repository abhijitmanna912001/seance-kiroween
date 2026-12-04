// Feature: ouija-board-behavior, Property 5: Closing exchange always answers GOODBYE
// **Validates: Requirements 5.1, 5.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { isYesNoQuestion, selectBoardAnswer } from "@/lib/board/answer"

const spiritId = fc.oneof(
  fc.constantFrom("morwenna", "ambrose", "lucinda"),
  fc.string({ maxLength: 20 })
)

// Yes/no questions plus a question of every category, and arbitrary text.
const question = fc.oneof(
  fc.constantFrom(
    "Will I be happy?",
    "Is anyone here?",
    "Can't you stay?",
    "Is it dangerous?",
    "Where is the house?",
    "When will it end?",
    "Who are you?",
    "Tell me a secret",
    "How will you kill me?",
    "Why do you want to kill me?",
    "who killed you?",
    "what do you want?",
    "what are you?",
    "are you evil?",
    "is it safe?",
    "r u there",
    "do u believe in ghosts",
    "whats ur name",
    "Can I leave?",
    "Why me?",
    ""
  ),
  fc.string({ maxLength: 40 })
)

const exchangeCount = fc.nat(100_000)
const previousBoardAnswer = fc.oneof(
  fc.constant(null),
  fc.constantFrom("YES", "NO", "GOODBYE", "SOON", "HERE"),
  fc.string({ maxLength: 12 })
)
const sessionStatus = fc.constantFrom("open", "closing", "closed")

describe("selectBoardAnswer closing exchange (Property 5)", () => {
  it("returns exactly GOODBYE whenever isClosingExchange is true", () => {
    fc.assert(
      fc.property(
        spiritId,
        question,
        exchangeCount,
        previousBoardAnswer,
        sessionStatus,
        (spirit, q, count, previous, status) => {
          expect(
            selectBoardAnswer({
              spiritId: spirit,
              question: q,
              exchangeCount: count,
              sessionStatus: status,
              previousBoardAnswer: previous,
              isClosingExchange: true,
            })
          ).toBe("GOODBYE")
        }
      )
    )
  })

  it("GOODBYE takes priority over yes/no questions", () => {
    fc.assert(
      fc.property(
        spiritId,
        fc.constantFrom("Will", "Is", "Can't", "Do", "Should", "Were"),
        fc.string({ maxLength: 20 }),
        exchangeCount,
        previousBoardAnswer,
        (spirit, head, rest, count, previous) => {
          const q = `${head} ${rest}`
          expect(isYesNoQuestion(q)).toBe(true)
          expect(
            selectBoardAnswer({
              spiritId: spirit,
              question: q,
              exchangeCount: count,
              sessionStatus: "open",
              previousBoardAnswer: previous,
              isClosingExchange: true,
            })
          ).toBe("GOODBYE")
        }
      )
    )
  })

  it("never returns GOODBYE when the exchange is not closing", () => {
    fc.assert(
      fc.property(
        spiritId,
        question,
        exchangeCount,
        previousBoardAnswer,
        sessionStatus,
        (spirit, q, count, previous, status) => {
          expect(
            selectBoardAnswer({
              spiritId: spirit,
              question: q,
              exchangeCount: count,
              sessionStatus: status,
              previousBoardAnswer: previous,
              isClosingExchange: false,
            })
          ).not.toBe("GOODBYE")
        }
      )
    )
  })
})
