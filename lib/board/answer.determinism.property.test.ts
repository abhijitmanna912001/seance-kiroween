// Feature: ouija-board-behavior, Property 3: Word_Answer determinism and normalization invariance (YES/NO and words)
// **Validates: Requirements 2.2, 2.3, 3.4, 3.5, 17.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  normalizeQuestion,
  selectBoardAnswer,
  type AnswerSelectorInput,
} from "@/lib/board/answer"

const spiritId = fc.constantFrom("morwenna", "silas", "unknown-spirit")

const questionText = fc.oneof(
  fc.string(),
  fc.string({ unit: "grapheme" }),
  // Biased towards yes/no and keyword questions.
  fc
    .tuple(
      fc.constantFrom(
        "Will",
        "is",
        "CAN'T",
        "Don't",
        "where",
        "who",
        "when",
        "r",
        "wat",
        "y",
        "do u",
        "How",
        "Why"
      ),
      fc.string({ maxLength: 20 })
    )
    .map(([head, rest]) => `${head} ${rest}`)
)

const previousAnswer = fc.oneof(
  fc.constant(null),
  fc.constantFrom("YES", "NO", "BONES", "WEST", "GOODBYE"),
  fc.string({ maxLength: 12 })
)

const base = fc.record({
  spiritId,
  exchangeCount: fc.integer({ min: 0, max: 1000 }),
  previousBoardAnswer: previousAnswer,
})

/** Rewrites a question without changing its normalized form. */
function perturb(
  question: string,
  flags: boolean[],
  pad: [string, string],
  punct: string
): string {
  const recased = [...question]
    .map((ch, i) => (flags[i % flags.length] ? ch.toUpperCase() : ch))
    .join("")
  // Extra punctuation/whitespace between tokens never joins or splits words.
  const spaced = recased.replace(/\s+/gu, (ws) => ws + ws)
  return `${pad[0]}${punct}${spaced}${punct}${pad[1]}`
}

const spaceChars = fc
  .array(fc.constantFrom(" ", "\t", "\n", "  "), { maxLength: 4 })
  .map((a) => a.join(""))
const punctChars = fc
  .array(fc.constantFrom("?", "!", ".", ",", ";", "…", "¿"), { maxLength: 4 })
  .map((a) => a.join(""))

function input(
  b: {
    spiritId: string
    exchangeCount: number
    previousBoardAnswer: string | null
  },
  question: string
): AnswerSelectorInput {
  return {
    ...b,
    question,
    sessionStatus: "open",
    isClosingExchange: false,
  }
}

describe("selectBoardAnswer determinism and normalization invariance (Property 3)", () => {
  it("returns identical output for identical inputs", () => {
    fc.assert(
      fc.property(base, questionText, (b, q) => {
        expect(selectBoardAnswer(input(b, q))).toBe(
          selectBoardAnswer(input(b, q))
        )
      })
    )
  })

  it("gives the same answer for questions that differ only by case, whitespace and punctuation", () => {
    fc.assert(
      fc.property(
        base,
        questionText,
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        fc.tuple(spaceChars, spaceChars),
        punctChars,
        (b, q, flags, pad, punct) => {
          const variant = perturb(q, flags, pad, punct)
          fc.pre(normalizeQuestion(variant) === normalizeQuestion(q))
          expect(selectBoardAnswer(input(b, variant))).toBe(
            selectBoardAnswer(input(b, q))
          )
        }
      )
    )
  })

  it("gives the same answer for any two questions with equal normalized form", () => {
    fc.assert(
      fc.property(
        base,
        fc.array(
          fc.constantFrom(
            "will",
            "is",
            "can",
            "cant",
            "do",
            "where",
            "who",
            "when",
            "danger",
            "house",
            "ghost",
            "you",
            "u",
            "ur",
            "r",
            "wat",
            "y",
            "kill",
            "drowned",
            "why",
            "how",
            "what",
            "want",
            "evil",
            "safe",
            "human",
            "anyone",
            "leave",
            "stay",
            "a1",
            "xyz"
          ),
          { minLength: 0, maxLength: 5 }
        ),
        fc.tuple(
          fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
          fc.tuple(spaceChars, spaceChars),
          punctChars
        ),
        fc.tuple(
          fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
          fc.tuple(spaceChars, spaceChars),
          punctChars
        ),
        (b, words, [flags1, pad1, punct1], [flags2, pad2, punct2]) => {
          // Both questions are derived from one base, so they share a
          // normalized form by construction (ASCII words only).
          const root = words.join(" ")
          const q1 = perturb(root, flags1, pad1, punct1)
          const q2 = perturb(root, flags2, pad2, punct2)
          expect(normalizeQuestion(q1)).toBe(normalizeQuestion(q2))
          expect(selectBoardAnswer(input(b, q1))).toBe(
            selectBoardAnswer(input(b, q2))
          )
        }
      )
    )
  })

  it("is unaffected by punctuation inserted anywhere, including inside words", () => {
    const words = fc.constantFrom(
      "do",
      "can",
      "is",
      "will",
      "where",
      "who",
      "when",
      "danger",
      "house",
      "ghost",
      "you",
      "u",
      "ur",
      "kill",
      "leave"
    )
    fc.assert(
      fc.property(
        base,
        fc.array(words, { minLength: 1, maxLength: 4 }),
        fc.array(
          fc.tuple(
            fc.nat(40),
            fc.constantFrom("'", "’", "-", ".", "?", "!", ",", "+", "¿")
          ),
          { maxLength: 6 }
        ),
        (b, ws, inserts) => {
          const clean = ws.join(" ")
          let noisy = clean
          for (const [pos, ch] of inserts) {
            const at = pos % (noisy.length + 1)
            noisy = noisy.slice(0, at) + ch + noisy.slice(at)
          }
          fc.pre(normalizeQuestion(noisy) === normalizeQuestion(clean))
          expect(selectBoardAnswer(input(b, noisy))).toBe(
            selectBoardAnswer(input(b, clean))
          )
        }
      )
    )
  })

  it("treats yes/no questions with different case, spacing and punctuation alike", () => {
    fc.assert(
      fc.property(
        base,
        fc.constantFrom("will", "is", "can", "do", "were"),
        fc.stringMatching(/^[a-z]{1,10}( [a-z]{1,10}){0,3}$/),
        (b, aux, rest) => {
          const plain = `${aux} ${rest}`
          const noisy = `  ${aux.toUpperCase()}   ${rest.toUpperCase()}?! `
          expect(selectBoardAnswer(input(b, noisy))).toBe(
            selectBoardAnswer(input(b, plain))
          )
        }
      )
    )
  })
})
