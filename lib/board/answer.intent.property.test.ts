// Feature: spirit-voices, Group 4: answers by intent and topic
// **Validates: Requirements 19.1-19.5, 20.1-20.6, 21.4-21.6, 23.1, 24.3**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  isValidBoardAnswer,
  isYesNoQuestion,
  selectBoardAnswer,
} from "@/lib/board/answer"
import { ANSWER_LISTS } from "@/lib/board/answer-lists"
import {
  hasDarkWord,
  hasDeathTopic,
  hasKindWord,
  questionIntent,
  tokens,
} from "@/lib/board/question-intent"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
const spiritId = fc.constantFrom(...SPIRITS)
const exchangeCount = fc.nat(100_000)

// Literals on purpose. Each intent word and the list it must answer from.
const INTENTS: readonly (readonly [string, string])[] = [
  ["why", "death-why"],
  ["who", "death-who"],
  ["whom", "death-who"],
  ["whos", "death-who"],
  ["how", "death-how"],
  ["when", "death-when"],
  ["where", "death-where"],
  ["what", "harm"],
  ["which", "harm"],
]
const STEMS = [
  "kill",
  "kills",
  "killed",
  "killing",
  "killer",
  "die",
  "dies",
  "died",
  "dying",
  "death",
  "dead",
  "slain",
  "hurt",
  "harm",
  "murder",
  "murdered",
  "murderer",
  "drown",
  "drowned",
  "drowning",
  "drowns",
]
// No question word, no auxiliary, no escape or presence word.
const FILLER = ["the", "old", "me", "him", "you", "us", "so", "dark", "ones"]
const filler = fc
  .array(fc.constantFrom(...FILLER), { maxLength: 3 })
  .map((words) => words.join(" "))

function ask(
  id: string,
  question: string,
  count: number,
  previous: string | null = null
) {
  return selectBoardAnswer({
    spiritId: id,
    question,
    exchangeCount: count,
    sessionStatus: "open",
    previousBoardAnswer: previous,
    isClosingExchange: false,
  })
}

describe("death questions answer from the list that matches the intent", () => {
  it("every death-topic question with a question word returns an entry of the matching list, never generic, YES or NO", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom(...INTENTS),
        fc.constantFrom(...STEMS),
        filler,
        filler,
        fc.boolean(),
        (id, count, [word, listName], stem, before, after, upper) => {
          const raw = `${word} ${before} ${stem} ${after}`
          const question = upper ? raw.toUpperCase() + "?" : raw + "?"
          fc.pre(!isYesNoQuestion(question))
          const answer = ask(id, question, count)
          const lists = ANSWER_LISTS[id] as unknown as Record<string, string[]>
          expect(lists[listName]).toContain(answer)
          expect(lists.generic).not.toContain(answer)
          expect(["YES", "NO"]).not.toContain(answer)
        }
      )
    )
  })

  it("a death-topic question with no question word answers from the harm list", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom(...STEMS),
        filler,
        (id, count, stem, after) => {
          const question = `tell me about the ${stem} ${after}`
          const answer = ask(id, question, count)
          expect(ANSWER_LISTS[id].harm).toContain(answer)
          expect(ANSWER_LISTS[id].generic).not.toContain(answer)
        }
      )
    )
  })

  it("the leftmost question word decides", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom("kill", "died", "drowned"),
        (id, count, stem) => {
          const lists = ANSWER_LISTS[id]
          expect(lists["death-who"]).toContain(
            ask(id, `who ${stem} you and why`, count)
          )
          expect(lists["death-why"]).toContain(
            ask(id, `why ${stem} you and who`, count)
          )
        }
      )
    )
  })

  it("a death-topic yes/no question is always YES", () => {
    const aux = ["will", "is", "are", "do", "did", "can", "would", "was"]
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom(...aux),
        fc.constantFrom(...STEMS),
        filler,
        (id, count, a, stem, after) => {
          expect(ask(id, `${a} you ${stem} ${after}?`, count)).toBe("YES")
        }
      )
    )
  })
})

describe("dark and kind words skew yes/no questions", () => {
  const aux = ["will", "is", "are", "do", "does", "can", "would", "was"]
  // Words that are not death, presence, escape or nature phrases.
  const dark = ["evil", "demon", "devil", "hell", "hate", "hates"]
  const kind = ["safe", "friend", "kind", "good", "love", "loves", "friendly"]
  it("a dark word gives YES, a kind word gives NO, and the dark word wins", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom(...aux),
        fc.constantFrom(...dark),
        fc.constantFrom(...kind),
        (id, count, a, d, k) => {
          expect(ask(id, `${a} it ${d}?`, count)).toBe("YES")
          expect(ask(id, `${a} it ${k}?`, count)).toBe("NO")
          expect(ask(id, `${a} it ${d} and ${k}?`, count)).toBe("YES")
          expect(ask(id, `${a} it ${k} and ${d}?`, count)).toBe("YES")
        }
      )
    )
  })

  it("a non-yes/no question is never answered YES or NO", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom(...dark, ...kind),
        (id, count, word) => {
          const answer = ask(id, `tell me about ${word}`, count)
          expect(["YES", "NO"]).not.toContain(answer)
        }
      )
    )
  })

  it("are you human and are you alive are NO", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        fc.constantFrom("human", "alive", "living", "real", "mortal"),
        (id, count, word) => {
          expect(ask(id, `are you ${word}?`, count)).toBe("NO")
        }
      )
    )
  })
})

describe("detection is total and linear", () => {
  it("never throws and returns the right types for any string", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (text) => {
        expect(typeof hasDeathTopic(text)).toBe("boolean")
        expect(typeof hasDarkWord(text)).toBe("boolean")
        expect(typeof hasKindWord(text)).toBe("boolean")
        expect(typeof questionIntent(text)).toBe("string")
        expect(Array.isArray(tokens(text))).toBe(true)
      })
    )
  })

  it("handles a very long adversarial question quickly", () => {
    const long = Array.from({ length: 20_000 }, (_, i) =>
      i % 3 === 0 ? "how" : i % 3 === 1 ? "drown" : "x"
    ).join(" ")
    const started = performance.now()
    expect(hasDeathTopic(long)).toBe(true)
    expect(questionIntent(long)).toBe("how")
    expect(hasDarkWord(long)).toBe(false)
    expect(
      isValidBoardAnswer(ask("morwenna", `${long} ${"y".repeat(5000)}`, 1))
    ).toBe(true)
    expect(performance.now() - started).toBeLessThan(2000)
  })
})

describe("invariants over death, want and nature questions", () => {
  const phrases = fc.constantFrom(
    "why do you want to kill me",
    "who killed you",
    "how do you want to kill me",
    "how did you die",
    "when will I die",
    "where did you die",
    "what do you want",
    "what are you",
    "are you evil",
    "is it safe",
    "are you human",
    "tell me something",
    "who are you"
  )
  const previous = fc.oneof(
    fc.constant(null),
    fc.constantFrom("YES", "NO", "SOON", "YOUR KIN", "NOT HUMAN")
  )

  it("answers are valid, deterministic, never GOODBYE unless closing, and never repeat the previous word", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        phrases,
        previous,
        fc.boolean(),
        (id, count, question, prev, closing) => {
          const input = {
            spiritId: id,
            question,
            exchangeCount: count,
            sessionStatus: closing ? ("closing" as const) : ("open" as const),
            previousBoardAnswer: prev,
            isClosingExchange: closing,
          }
          const answer = selectBoardAnswer(input)
          expect(isValidBoardAnswer(answer)).toBe(true)
          expect(selectBoardAnswer(input)).toBe(answer)
          expect(answer === "GOODBYE").toBe(closing)
          const ownName = ["MORWENNA", "AMBROSE", "LUCINDA"].includes(answer)
          if (!closing && !["YES", "NO"].includes(answer) && !ownName) {
            expect(answer).not.toBe(prev)
          }
        }
      )
    )
  })
})
