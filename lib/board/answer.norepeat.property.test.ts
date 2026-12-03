// Feature: ouija-board-behavior, Property 4: No consecutive repeated Word_Answers across a session
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 17.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { ANSWER_LISTS, type AnswerCategory } from "@/lib/board/answer-lists"
import {
  matchAnswerCategory,
  normalizeQuestion,
  selectBoardAnswer,
} from "@/lib/board/answer"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
const CATEGORIES: readonly AnswerCategory[] = [
  "warning",
  "place",
  "time",
  "person",
  "generic",
]
const CATEGORY_QUESTIONS: Record<AnswerCategory, string> = {
  warning: "Beware of danger",
  place: "where is it",
  time: "when will it end",
  person: "who are you",
  generic: "tell me something",
}

const EXEMPT = new Set(["YES", "NO", "GOODBYE"])

const spiritId = fc.constantFrom(...SPIRITS)

// Mix of yes/no questions and word-answer questions of every category.
const questionText = fc.oneof(
  fc.constantFrom(
    "Will I be happy?",
    "Is anyone here?",
    "Can't you stay?",
    "Is it dangerous?",
    "Where is the house?",
    "When will it end?",
    "Who are you?",
    "Tell me a secret",
    "What is your name",
    "Why do you linger"
  ),
  fc.string({ maxLength: 30 }),
  fc
    .tuple(
      fc.constantFrom("Will", "is", "where", "who", "when", "careful", "tell"),
      fc.string({ maxLength: 12 })
    )
    .map(([head, rest]) => `${head} ${rest}`)
)

// Repeated identical questions are common, so draw from a small pool too.
const questionSequence = fc.oneof(
  fc.array(questionText, { minLength: 1, maxLength: 40 }),
  fc
    .tuple(questionText, fc.integer({ min: 2, max: 40 }))
    .map(([q, n]) => Array.from({ length: n }, () => q)),
  fc
    .array(questionText, { minLength: 1, maxLength: 4 })
    .chain((pool) =>
      fc.array(fc.constantFrom(...pool), { minLength: 1, maxLength: 40 })
    )
)

interface FakeSession {
  previousBoardAnswer: string | null
  exchangeCount: number
}

/** Hand-rolled stand-in for the session store: feeds each answer back. */
function ask(
  session: FakeSession,
  spirit: string,
  question: string
): { session: FakeSession; answer: string } {
  const answer = selectBoardAnswer({
    spiritId: spirit,
    question,
    exchangeCount: session.exchangeCount,
    sessionStatus: "open",
    previousBoardAnswer: session.previousBoardAnswer,
    isClosingExchange: false,
  })
  return {
    answer,
    session: {
      previousBoardAnswer: answer,
      exchangeCount: session.exchangeCount + 1,
    },
  }
}

function replay(spirit: string, questions: readonly string[]): string[] {
  let session: FakeSession = { previousBoardAnswer: null, exchangeCount: 0 }
  const answers: string[] = []
  for (const question of questions) {
    const step = ask(session, spirit, question)
    session = step.session
    answers.push(step.answer)
  }
  return answers
}

describe("selectBoardAnswer never repeats a Word_Answer consecutively (Property 4)", () => {
  it("consecutive Word_Answers differ across simulated sessions", () => {
    fc.assert(
      fc.property(spiritId, questionSequence, (spirit, questions) => {
        const answers = replay(spirit, questions)
        for (let i = 1; i < answers.length; i++) {
          const prev = answers[i - 1]
          const curr = answers[i]
          if (EXEMPT.has(prev) || EXEMPT.has(curr)) continue
          expect(curr).not.toBe(prev)
        }
      })
    )
  })

  it("allows consecutive YES/YES or NO/NO without treating them as failures", () => {
    // "Will it?" is yes/no; the same question repeated yields only YES/NO,
    // so consecutive repeats are expected to occur and to be accepted.
    fc.assert(
      fc.property(
        spiritId,
        fc.integer({ min: 2, max: 40 }),
        (spirit, count) => {
          const answers = replay(
            spirit,
            Array.from({ length: count }, () => "Will it rain?")
          )
          expect(answers.every((a) => a === "YES" || a === "NO")).toBe(true)
        }
      )
    )
    const longRun = replay(
      "morwenna",
      Array.from({ length: 60 }, () => "Is anyone here?")
    )
    const hasRepeat = longRun.some((a, i) => i > 0 && a === longRun[i - 1])
    expect(hasRepeat).toBe(true)
  })

  it("the first Word_Answer of a session is never constrained", () => {
    fc.assert(
      fc.property(
        spiritId,
        fc.constantFrom(...CATEGORIES),
        fc.nat(1000),
        (spirit, category, count) => {
          const list = ANSWER_LISTS[spirit][category]
          const fresh = selectBoardAnswer({
            spiritId: spirit,
            question: CATEGORY_QUESTIONS[category],
            exchangeCount: count,
            sessionStatus: "open",
            previousBoardAnswer: null,
            isClosingExchange: false,
          })
          expect(list).toContain(fresh)
        }
      )
    )
  })

  it("wraps around to the first entry when the previous answer is the last entry", () => {
    fc.assert(
      fc.property(
        spiritId,
        fc.constantFrom(...CATEGORIES),
        fc.nat(5000),
        (spirit, category, count) => {
          const list = ANSWER_LISTS[spirit][category]
          const question = CATEGORY_QUESTIONS[category]
          fc.pre(matchAnswerCategory(normalizeQuestion(question)) === category)
          const natural = selectBoardAnswer({
            spiritId: spirit,
            question,
            exchangeCount: count,
            sessionStatus: "open",
            previousBoardAnswer: null,
            isClosingExchange: false,
          })
          const last = list[list.length - 1]
          fc.pre(natural === last)
          const next = selectBoardAnswer({
            spiritId: spirit,
            question,
            exchangeCount: count,
            sessionStatus: "open",
            previousBoardAnswer: last,
            isClosingExchange: false,
          })
          expect(next).not.toBe(last)
          expect(next).toBe(list[0])
        }
      )
    )
  })
})
