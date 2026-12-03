// Feature: ouija-board-behavior, Property 8: Invalid Board_Frame answers are discarded safely
// **Validates: Requirements 6.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import { isValidBoardAnswer } from "@/lib/board/answer"

const FIXED_ANSWERS = ["YES", "NO", "GOODBYE"]
const LIST_ANSWERS = Object.values(ANSWER_LISTS).flatMap((lists) =>
  Object.values(lists).flat()
)
const VALID_ANSWERS = [...FIXED_ANSWERS, ...LIST_ANSWERS]

const validAnswer = fc.constantFrom(...VALID_ANSWERS)
const upperChar = fc.constantFrom(..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""))
const upperWord = (minLength: number, maxLength: number) =>
  fc.array(upperChar, { minLength, maxLength }).map((chars) => chars.join(""))

// Independent oracle for the Word_Answer shape (Requirement 6.5).
const WORD_SHAPE = /^[A-Z]+(?: [A-Z]+)?$/
function matchesSpec(value: string): boolean {
  return (
    FIXED_ANSWERS.includes(value) ||
    (value.length <= 12 && WORD_SHAPE.test(value))
  )
}

/** Inserts `insert` into `base` at an index derived from `position`. */
function insertAt(base: string, insert: string, position: number): string {
  const index = position % (base.length + 1)
  return base.slice(0, index) + insert + base.slice(index)
}

const nonString = fc.oneof(
  fc.integer(),
  fc.double({ noNaN: false }),
  fc.bigInt(),
  fc.boolean(),
  fc.constant(null),
  fc.constant(undefined),
  fc.constant(Symbol("answer")),
  fc.array(fc.string()),
  fc.array(validAnswer, { minLength: 1, maxLength: 1 }),
  fc.object(),
  fc.dictionary(fc.string(), fc.string()),
  fc.constant({ toString: () => "YES" }),
  fc.constant(() => "YES"),
  fc.anything().map((value) => (typeof value === "string" ? [value] : value))
)

const arbitraryString = fc.oneof(
  fc.string(),
  fc.string({ unit: "grapheme" }),
  fc.string({ unit: "binary" }),
  fc.string({ minLength: 1000, maxLength: 20000 }),
  upperWord(13, 5000),
  fc.constant("")
)

const anyValue = fc.oneof(
  nonString,
  arbitraryString,
  validAnswer,
  fc.constantFrom("", " ", "\n", "\u0000", "\u{1F47B}", "ＹＥＳ")
)

// Strings that must be rejected, built by mutating valid answers or directly.
const invalidString = fc.oneof(
  // empty and whitespace only
  fc.constantFrom("", " ", "  ", "\t", "\n"),
  // lowercase or mixed case of any valid answer
  validAnswer.map((answer) => answer.toLowerCase()),
  fc.tuple(validAnswer, fc.nat()).map(([answer, position]) => {
    // Lowercase a single letter. Answers contain letters at most positions,
    // so fall back to the first letter when the pick is a space.
    const index =
      answer[position % answer.length] === " " ? 0 : position % answer.length
    return (
      answer.slice(0, index) +
      answer[index].toLowerCase() +
      answer.slice(index + 1)
    )
  }),
  // digits
  fc
    .tuple(validAnswer, fc.integer({ min: 0, max: 9 }), fc.nat())
    .map(([answer, digit, position]) =>
      insertAt(answer, String(digit), position)
    ),
  upperWord(1, 5).map((word) => `${word}1`),
  // punctuation and symbols
  fc
    .tuple(
      validAnswer,
      fc.constantFrom(..."!.,?'-_;:\"()*&#@/\\".split("")),
      fc.nat()
    )
    .map(([answer, mark, position]) => insertAt(answer, mark, position)),
  // leading, trailing and double spaces, and other whitespace
  fc
    .tuple(
      validAnswer,
      fc.constantFrom(" ", "  ", "\t", "\n", "\r\n", "\u00a0")
    )
    .map(([answer, space]) => space + answer),
  fc
    .tuple(
      validAnswer,
      fc.constantFrom(" ", "  ", "\t", "\n", "\r\n", "\u00a0")
    )
    .map(([answer, space]) => answer + space),
  fc
    .tuple(upperWord(1, 5), upperWord(1, 5))
    .map(([first, second]) => `${first}  ${second}`),
  fc
    .tuple(upperWord(1, 5), upperWord(1, 5))
    .map(([first, second]) => `${first}\t${second}`),
  // more than two words
  fc
    .array(upperWord(1, 2), { minLength: 3, maxLength: 6 })
    .map((words) => words.join(" ")),
  // longer than 12 characters, one word and two words
  upperWord(13, 60),
  fc
    .tuple(upperWord(1, 20), upperWord(1, 20))
    .filter(([first, second]) => first.length + second.length + 1 > 12)
    .map(([first, second]) => `${first} ${second}`),
  // valid answer with extra characters appended to push it past 12
  fc
    .tuple(validAnswer, upperWord(13, 20))
    .map(([answer, extra]) => answer + extra),
  // non-ASCII lookalikes
  fc.constantFrom("YÈS", "ＹＥＳ", "NÖ", "GOODBYÉ", "ÉCHO")
)

describe("isValidBoardAnswer (Property 8)", () => {
  it("never throws for any value", () => {
    fc.assert(
      fc.property(anyValue, (value) => {
        expect(() => isValidBoardAnswer(value)).not.toThrow()
        expect(typeof isValidBoardAnswer(value)).toBe("boolean")
      })
    )
  })

  it("accepts YES, NO, GOODBYE and every catalog entry", () => {
    expect(VALID_ANSWERS.length).toBeGreaterThan(FIXED_ANSWERS.length)
    fc.assert(
      fc.property(validAnswer, (answer) => {
        expect(isValidBoardAnswer(answer)).toBe(true)
      })
    )
  })

  it("rejects every non-string value", () => {
    fc.assert(
      fc.property(nonString, (value) => {
        expect(isValidBoardAnswer(value)).toBe(false)
      })
    )
  })

  it("rejects malformed strings (case, digits, punctuation, spacing, word count, length)", () => {
    fc.assert(
      fc.property(invalidString, (value) => {
        expect(matchesSpec(value)).toBe(false)
        expect(isValidBoardAnswer(value)).toBe(false)
      })
    )
  })

  it("rejects any string longer than 12 characters", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 13, maxLength: 5000 }),
        arbitraryString,
        (longString, other) => {
          expect(isValidBoardAnswer(longString)).toBe(false)
          if (other.length > 12) {
            expect(isValidBoardAnswer(other)).toBe(false)
          }
        }
      )
    )
  })

  it("is a type guard: true implies a string matching the Word_Answer shape or YES/NO/GOODBYE", () => {
    fc.assert(
      fc.property(anyValue, (value: unknown) => {
        if (isValidBoardAnswer(value)) {
          // Narrowed to string by the guard; no cast needed.
          const narrowed: string = value
          expect(typeof narrowed).toBe("string")
          expect(matchesSpec(narrowed)).toBe(true)
        } else if (typeof value === "string") {
          expect(matchesSpec(value)).toBe(false)
        }
      })
    )
  })
})
