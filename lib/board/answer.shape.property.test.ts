// Feature: ouija-board-behavior, Property 2: Answer_Selector output is always well-formed
// **Validates: Requirements 2.1, 3.1, 3.3, 17.2**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import { isValidBoardAnswer, selectBoardAnswer } from "@/lib/board/answer"

const KNOWN_IDS = Object.keys(ANSWER_LISTS)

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
      fc.constantFrom(
        "will",
        "is",
        "where",
        "when",
        "who",
        "danger",
        "why",
        "how",
        "r u",
        "do u",
        "wat",
        "ur name",
        "kill",
        "drowned",
        "evil",
        "safe",
        "human",
        "want",
        "what",
        "leave",
        "anyone",
        "stay"
      ),
      fc.string({ maxLength: 40 })
    )
    .map(([w, rest]) => `${w} ${rest}`)
)

const allWords = Object.values(ANSWER_LISTS).flatMap((lists) =>
  Object.values(lists).flat()
)

const previousArb = fc.oneof(
  fc.constant(null),
  fc.constantFrom("YES", "NO", "GOODBYE", ...allWords),
  fc.string({ maxLength: 20 })
)

describe("Property 2: Answer_Selector output is always well-formed", () => {
  it("returns YES, NO, GOODBYE or a valid Word_Answer from the spirit's lists", () => {
    fc.assert(
      fc.property(
        spiritIdArb,
        questionArb,
        fc.nat({ max: 1000 }),
        fc.constantFrom("open", "closing", "closed"),
        previousArb,
        fc.boolean(),
        (
          spiritId,
          question,
          exchangeCount,
          sessionStatus,
          previousBoardAnswer,
          isClosingExchange
        ) => {
          const answer = selectBoardAnswer({
            spiritId,
            question,
            exchangeCount,
            sessionStatus,
            previousBoardAnswer,
            isClosingExchange,
          })

          expect(isValidBoardAnswer(answer)).toBe(true)
          expect(answer).toMatch(/^[A-Z]+(?: [A-Z]+)?$/)
          expect(answer.length).toBeLessThanOrEqual(12)
          expect(answer.split(" ").length).toBeLessThanOrEqual(2)

          if (isClosingExchange) {
            expect(answer).toBe("GOODBYE")
          } else if (answer !== "YES" && answer !== "NO") {
            const lists = Object.hasOwn(ANSWER_LISTS, spiritId)
              ? ANSWER_LISTS[spiritId]
              : ANSWER_LISTS.morwenna
            const spiritWords = Object.values(lists).flat()
            expect(spiritWords).toContain(answer)
          }
        }
      )
    )
  })
})
