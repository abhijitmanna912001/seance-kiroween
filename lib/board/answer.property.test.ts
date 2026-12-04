// Feature: spirit-voices, Group 1: answers that fit the question
// **Validates: Requirements 1.1-1.6, 2.1-2.10, 3.1-3.9, 4.1-4.5, 5.2-5.4, 6.1-6.5, 16.1-16.10**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  isValidBoardAnswer,
  isYesNoQuestion,
  matchAnswerCategory,
  normalizeQuestion,
  normalizeSlang,
  selectBoardAnswer,
} from "@/lib/board/answer"
import { ANSWER_LISTS, type AnswerCategory } from "@/lib/board/answer-lists"
import { stableHash } from "@/lib/spirits/engine"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
type SpiritId = (typeof SPIRITS)[number]

// Written as literals on purpose, not imported from the code under test.
const OWN_NAME: Record<SpiritId, string> = {
  morwenna: "MORWENNA",
  ambrose: "AMBROSE",
  lucinda: "LUCINDA",
}
const CATEGORIES: readonly AnswerCategory[] = [
  "harm",
  "presence",
  "escape",
  "own-name",
  "why",
  "how",
  "stay",
  "warning",
  "place",
  "time",
  "person",
  "death-why",
  "death-who",
  "death-how",
  "death-when",
  "death-where",
  "want",
  "nature",
  "generic",
]
const AUXILIARIES = [
  "will",
  "is",
  "are",
  "am",
  "do",
  "does",
  "did",
  "can",
  "could",
  "should",
  "would",
  "has",
  "have",
  "was",
  "were",
] as const

const spiritId = fc.constantFrom(...SPIRITS)
const exchangeCount = fc.nat(100_000)
const previousAnswer = fc.oneof(
  fc.constant(null),
  fc.constantFrom("YES", "NO", "GOODBYE", "SOON", "HERE", "DROWNING"),
  fc.string({ maxLength: 12 })
)

interface Ask {
  spiritId: string
  question: string
  exchangeCount: number
  previousBoardAnswer: string | null
  isClosingExchange?: boolean
}

function ask(a: Ask): string {
  return selectBoardAnswer({
    spiritId: a.spiritId,
    question: a.question,
    exchangeCount: a.exchangeCount,
    sessionStatus: "open",
    previousBoardAnswer: a.previousBoardAnswer,
    isClosingExchange: a.isClosingExchange ?? false,
  })
}

/**
 * Wraps a lowercase phrase in noise that normalization must remove: random
 * case, leading and trailing junk, and chat slang for you / your / are.
 */
function decorated(phrase: string) {
  return fc
    .tuple(
      fc.constantFrom("", " ", "  ", "\t", "¿", "  ¡"),
      fc.constantFrom("", "?", "??", "!", ".", " ?", "..."),
      fc.array(fc.boolean(), { minLength: 1, maxLength: 7 }),
      fc.boolean()
    )
    .map(([lead, trail, flags, slang]) => {
      const base = slang
        ? phrase
            .replace(/\byou\b/g, "u")
            .replace(/\byour\b/g, "ur")
            .replace(/\bare\b/g, "r")
        : phrase
      const cased = [...base]
        .map((ch, i) => (flags[i % flags.length] ? ch.toUpperCase() : ch))
        .join("")
      return `${lead}${cased}${trail}`
    })
}

describe("answer lists (Properties: every entry is valid, none over 12)", () => {
  const entries = SPIRITS.flatMap((id) =>
    CATEGORIES.flatMap((category) =>
      ANSWER_LISTS[id][category].map((entry) => ({ id, category, entry }))
    )
  )

  it("every entry is a valid, uppercase, non-reserved Board_Answer of at most 12 characters", () => {
    fc.assert(
      fc.property(fc.constantFrom(...entries), ({ entry }) => {
        expect(isValidBoardAnswer(entry)).toBe(true)
        expect(entry).toBe(entry.toUpperCase())
        expect(entry).toMatch(/^[A-Z]+(?: [A-Z]+)?$/)
        expect(entry.length).toBeLessThanOrEqual(12)
        expect(["YES", "NO", "GOODBYE"]).not.toContain(entry)
      }),
      { numRuns: Math.max(100, entries.length) }
    )
  })

  it("every list has 8+ entries (12+ for generic) and own-name has exactly one", () => {
    fc.assert(
      fc.property(spiritId, fc.constantFrom(...CATEGORIES), (id, category) => {
        const list = ANSWER_LISTS[id][category]
        if (category === "own-name") expect(list).toHaveLength(1)
        else if (category === "generic")
          expect(list.length).toBeGreaterThanOrEqual(12)
        else expect(list.length).toBeGreaterThanOrEqual(8)
        expect(new Set(list).size).toBe(list.length)
      })
    )
  })
})

describe("presence questions are always YES", () => {
  const presencePhrases = [
    "is anyone there",
    "are there any ghosts",
    "is there a ghost",
    "is there a spirit",
    "are you here",
    "do you believe in ghosts",
    "can anyone hear me",
    "does anyone know",
  ]

  it("holds for any spirit, exchange count and previous answer, with case, whitespace, punctuation and slang noise", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc
          .constantFrom(...presencePhrases)
          .chain((phrase) => decorated(phrase)),
        (id, count, previous, question) => {
          expect(
            ask({
              spiritId: id,
              question,
              exchangeCount: count,
              previousBoardAnswer: previous,
            })
          ).toBe("YES")
        }
      )
    )
  })
})

describe("escape questions are always NO", () => {
  const escapeWords = [
    "leave",
    "leaving",
    "escape",
    "escaping",
    "let me go",
    "quit",
    "quitting",
    "stop",
    "stopping",
  ]
  const subjects = ["i", "we", "you", "they", "she"]

  it("holds for yes/no questions with an escape phrase and no harm or presence phrase", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc
          .tuple(
            fc.constantFrom(...AUXILIARIES),
            fc.constantFrom(...subjects),
            fc.constantFrom(...escapeWords)
          )
          .chain(([aux, subject, word]) =>
            decorated(`${aux} ${subject} ${word}`)
          ),
        (id, count, previous, question) => {
          expect(isYesNoQuestion(normalizeQuestion(question))).toBe(true)
          expect(
            ask({
              spiritId: id,
              question,
              exchangeCount: count,
              previousBoardAnswer: previous,
            })
          ).toBe("NO")
        }
      )
    )
  })
})

describe("death-topic yes/no questions are always YES", () => {
  const harmWords = [
    "kill",
    "die",
    "dead",
    "murder",
    "hurt",
    "harm",
    "end me",
    "killed",
    "died",
    "dying",
    "slain",
    "killer",
    "murdered",
    "drowned",
    "drowning",
  ]
  const subjects = ["i", "we", "you", "they", "she"]

  it("holds for any yes/no question that contains a death phrase", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc
          .tuple(
            fc.constantFrom(...AUXILIARIES),
            fc.constantFrom(...subjects),
            fc.constantFrom(...harmWords)
          )
          .chain(([aux, subject, word]) =>
            decorated(`${aux} ${subject} ${word} me`)
          ),
        (id, count, previous, question) => {
          expect(
            ask({
              spiritId: id,
              question,
              exchangeCount: count,
              previousBoardAnswer: previous,
            })
          ).toBe("YES")
        }
      )
    )
  })
})

describe("own-name answers equal the spirit name", () => {
  const nameLeads = ["what is", "whats", "tell me", "say"]
  const namePhrases = [
    "your name",
    "who are you",
    "who r u",
    "name of the ghost",
    "name of the spirit",
    "name of ghost",
  ]

  it("answers MORWENNA, AMBROSE or LUCINDA for a non-yes/no name question", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc
          .tuple(fc.constantFrom(...nameLeads), fc.constantFrom(...namePhrases))
          .chain(([lead, phrase]) => decorated(`${lead} ${phrase}`)),
        (id, count, previous, question) => {
          expect(
            ask({
              spiritId: id,
              question,
              exchangeCount: count,
              previousBoardAnswer: previous,
            })
          ).toBe(OWN_NAME[id])
        }
      )
    )
  })
})

describe("slang normalization", () => {
  const slangPairs: readonly (readonly [string, string])[] = [
    ["you", "u"],
    ["your", "ur"],
    ["are", "r"],
    ["what", "wat"],
    ["why", "y"],
  ]
  const plainWords = [
    "you",
    "your",
    "are",
    "what",
    "why",
    "kill",
    "leave",
    "anyone",
    "stay",
    "ghost",
    "name",
    "who",
    "how",
    "will",
    "is",
    "do",
    "can",
    "i",
    "me",
    "here",
    "there",
    "believe",
    "in",
    "the",
  ]

  it("is idempotent and total for arbitrary strings", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.string({ unit: "grapheme" }),
          fc.string({ minLength: 1000, maxLength: 3000 })
        ),
        (text) => {
          const once = normalizeSlang(text)
          expect(normalizeSlang(once)).toBe(once)
          const full = normalizeQuestion(text)
          expect(normalizeQuestion(full)).toBe(full)
        }
      )
    )
  })

  it("rewrites whole tokens only and leaves longer words alone", () => {
    expect(normalizeSlang("u r y")).toBe("you are why")
    expect(normalizeSlang("ur wat")).toBe("your what")
    fc.assert(
      fc.property(
        fc.constantFrom(
          "your",
          "you",
          "year",
          "water",
          "why",
          "are",
          "what",
          "ruby",
          "under",
          "yes",
          "uranium",
          "wath",
          "yur"
        ),
        (word) => {
          expect(normalizeSlang(word)).toBe(word)
        }
      )
    )
  })

  it("never changes the answer: slang spelling and full words give the same Board_Answer, and it stays valid", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc.array(fc.constantFrom(...plainWords), {
          minLength: 0,
          maxLength: 8,
        }),
        fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }),
        (id, count, previous, words, useSlang) => {
          const plain = words.join(" ")
          const slangged = words
            .map((word, i) => {
              const pair = slangPairs.find(([full]) => full === word)
              return pair && useSlang[i] ? pair[1] : word
            })
            .join(" ")
          const a = ask({
            spiritId: id,
            question: plain,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          const b = ask({
            spiritId: id,
            question: slangged,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          expect(isValidBoardAnswer(a)).toBe(true)
          expect(isValidBoardAnswer(b)).toBe(true)
          expect(b).toBe(a)
        }
      )
    )
  })

  it("keeps answers valid and never throws for slang-only and arbitrary questions", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc.oneof(
          fc
            .array(fc.constantFrom("u", "ur", "r", "wat", "y", ""), {
              maxLength: 12,
            })
            .map((tokens) => tokens.join(" ")),
          fc.string({ maxLength: 120 }),
          fc.string({ unit: "grapheme", maxLength: 60 })
        ),
        (id, count, previous, question) => {
          const answer = ask({
            spiritId: id,
            question,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          expect(isValidBoardAnswer(answer)).toBe(true)
        }
      )
    )
  })
})

describe("selection invariants", () => {
  const anyQuestion = fc.oneof(
    fc.string({ maxLength: 80 }),
    fc.constantFrom(
      "How will you kill me?",
      "is anyone there",
      "can i leave",
      "whats ur name",
      "why me",
      "Will I be happy?",
      "stay"
    )
  )

  it("is deterministic", () => {
    fc.assert(
      fc.property(
        spiritId,
        anyQuestion,
        exchangeCount,
        previousAnswer,
        (id, question, count, previous) => {
          const input = {
            spiritId: id,
            question,
            exchangeCount: count,
            previousBoardAnswer: previous,
          }
          expect(ask(input)).toBe(ask(input))
        }
      )
    )
  })

  it("returns GOODBYE if and only if the exchange is closing", () => {
    fc.assert(
      fc.property(
        spiritId,
        anyQuestion,
        exchangeCount,
        previousAnswer,
        fc.boolean(),
        (id, question, count, previous, closing) => {
          const answer = ask({
            spiritId: id,
            question,
            exchangeCount: count,
            previousBoardAnswer: previous,
            isClosingExchange: closing,
          })
          expect(answer === "GOODBYE").toBe(closing)
        }
      )
    )
  })

  it("never repeats the previous Word_Answer, except the single-entry own-name list", () => {
    fc.assert(
      fc.property(
        spiritId,
        anyQuestion,
        exchangeCount,
        fc.constantFrom(
          ...SPIRITS.flatMap((id) =>
            CATEGORIES.flatMap((category) => ANSWER_LISTS[id][category])
          )
        ),
        (id, question, count, previous) => {
          const answer = ask({
            spiritId: id,
            question,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          if (answer === "YES" || answer === "NO") return
          if (answer === OWN_NAME[id]) return
          expect(answer).not.toBe(previous)
        }
      )
    )
  })

  it("a yes/no question always gets YES or NO, and a non-yes/no question never does", () => {
    fc.assert(
      fc.property(
        spiritId,
        exchangeCount,
        previousAnswer,
        fc.constantFrom(...AUXILIARIES),
        fc.constantFrom("what", "who", "why", "how", "tell", "where", "when"),
        fc.string({ maxLength: 40 }),
        (id, count, previous, aux, head, rest) => {
          const yesNo = ask({
            spiritId: id,
            question: `${aux} ${rest}`,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          expect(["YES", "NO"]).toContain(yesNo)
          const open = ask({
            spiritId: id,
            question: `${head} ${rest}`,
            exchangeCount: count,
            previousBoardAnswer: previous,
          })
          expect(["YES", "NO"]).not.toContain(open)
        }
      )
    )
  })

  it("other yes/no questions keep the hash coin flip, and both answers occur", () => {
    const seen = new Set<string>()
    fc.assert(
      fc.property(spiritId, exchangeCount, (id, count) => {
        const question = "Will I be happy?"
        expect(matchAnswerCategory(normalizeQuestion(question))).toBe("generic")
        const answer = ask({
          spiritId: id,
          question,
          exchangeCount: count,
          previousBoardAnswer: null,
        })
        const hash = stableHash(
          `${id}\u0000${normalizeQuestion(question)}\u0000${count}`
        )
        expect(answer).toBe(hash % 2 === 0 ? "YES" : "NO")
        seen.add(answer)
      })
    )
    expect([...seen].sort()).toEqual(["NO", "YES"])
  })

  it("yes/no questions in own-name and stay still use the coin flip", () => {
    fc.assert(
      fc.property(spiritId, exchangeCount, (id, count) => {
        for (const question of ["Is your name Morwenna?", "Will you stay?"]) {
          const answer = ask({
            spiritId: id,
            question,
            exchangeCount: count,
            previousBoardAnswer: null,
          })
          const hash = stableHash(
            `${id}\u0000${normalizeQuestion(question)}\u0000${count}`
          )
          expect(answer).toBe(hash % 2 === 0 ? "YES" : "NO")
        }
      })
    )
  })
})

describe("category order", () => {
  // Each phrase matches only its own category, written so that two of them
  // can be joined into one question.
  const phrase: Record<string, string> = {
    harm: "kill",
    presence: "anyone",
    escape: "leave",
    "own-name": "your name",
    stay: "stay",
    warning: "danger",
    place: "where",
    time: "when",
    person: "who",
  }
  // A death phrase turns an intent word into a death list (Requirement 20.1).
  const deathWith: Record<string, string> = {
    place: "death-where",
    time: "death-when",
    person: "death-who",
    why: "death-why",
    how: "death-how",
  }
  const order = [
    "harm",
    "presence",
    "escape",
    "own-name",
    "why",
    "how",
    "stay",
    "warning",
    "place",
    "time",
    "person",
  ] as const
  /** Expected category of a pair, in the new order. */
  function expectedPair(a: string, b: string): string {
    if (a === "harm" || b === "harm") {
      const other = a === "harm" ? b : a
      return deathWith[other] ?? "harm"
    }
    return order.indexOf(a as (typeof order)[number]) <
      order.indexOf(b as (typeof order)[number])
      ? a
      : b
  }

  it("a new category beats every existing category in the same question", () => {
    const newer = ["presence", "escape", "own-name", "stay"] as const
    const older = ["warning", "place", "time", "person"] as const
    fc.assert(
      fc.property(
        fc.constantFrom(...newer),
        fc.constantFrom(...older),
        fc.boolean(),
        (n, o, newerFirst) => {
          const text = newerFirst
            ? `${phrase[n]} ${phrase[o]}`
            : `${phrase[o]} ${phrase[n]}`
          expect(matchAnswerCategory(normalizeQuestion(text))).toBe(n)
        }
      )
    )
    for (const lead of ["why", "how"] as const) {
      for (const o of older) {
        expect(matchAnswerCategory(`${lead} ${phrase[o]}`)).toBe(lead)
      }
    }
  })

  it("presence, escape and own-name beat a leading why or how, which beat stay and the existing categories", () => {
    const before = ["presence", "escape", "own-name"] as const
    const after = ["stay", "warning", "place", "time", "person"] as const
    fc.assert(
      fc.property(
        fc.constantFrom("why", "how"),
        fc.constantFrom(...before),
        fc.constantFrom(...after),
        (lead, early, late) => {
          expect(
            matchAnswerCategory(normalizeQuestion(`${lead} ${phrase[early]}`))
          ).toBe(early)
          expect(
            matchAnswerCategory(normalizeQuestion(`${lead} ${phrase[late]}`))
          ).toBe(lead)
        }
      )
    )
  })

  it("a death phrase beats every other category and picks its list from the question word", () => {
    const others = [
      "presence",
      "escape",
      "own-name",
      "stay",
      "warning",
      "place",
      "time",
      "person",
    ] as const
    fc.assert(
      fc.property(fc.constantFrom(...others), fc.boolean(), (o, deathFirst) => {
        const text = deathFirst
          ? `${phrase.harm} ${phrase[o]}`
          : `${phrase[o]} ${phrase.harm}`
        expect(matchAnswerCategory(normalizeQuestion(text))).toBe(
          expectedPair("harm", o)
        )
      })
    )
    for (const lead of ["why", "how"] as const) {
      expect(matchAnswerCategory(`${lead} kill`)).toBe(deathWith[lead])
    }
  })

  it("the earlier of two categories in the order wins", () => {
    const keyed = order.filter((c) => c !== "why" && c !== "how")
    fc.assert(
      fc.property(
        fc.constantFrom(...keyed),
        fc.constantFrom(...keyed),
        fc.boolean(),
        (a, b, aFirst) => {
          fc.pre(a !== b)
          const text = aFirst
            ? `${phrase[a]} ${phrase[b]}`
            : `${phrase[b]} ${phrase[a]}`
          expect(matchAnswerCategory(normalizeQuestion(text))).toBe(
            expectedPair(a, b)
          )
        }
      )
    )
  })

  it("the word name alone is not a person question any more", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("tell me a name", "give name", "a name", "name"),
        (text) => {
          expect(matchAnswerCategory(text)).toBe("generic")
        }
      )
    )
    expect(matchAnswerCategory("who has a name")).toBe("person")
  })
})
