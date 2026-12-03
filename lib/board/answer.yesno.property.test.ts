// Feature: ouija-board-behavior, Property 1: Yes/no detection is total and word-boundary correct
// **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 17.1**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { isYesNoQuestion } from "@/lib/board/answer"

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

const auxiliary = fc.constantFrom(...AUXILIARIES)

/** Leading whitespace and punctuation that must be ignored. */
const leadingJunk = fc
  .array(fc.constantFrom(..." \t\n\r.,!?;:\"'-()¿¡…«»".split("")), {
    maxLength: 8,
  })
  .map((chars) => chars.join(""))

/** Any casing of a lowercase ASCII word. */
function withRandomCase(word: string) {
  return fc
    .array(fc.boolean(), { minLength: word.length, maxLength: word.length })
    .map((flags) =>
      word
        .split("")
        .map((ch, i) => (flags[i] ? ch.toUpperCase() : ch))
        .join("")
    )
}

/** What follows the first word: nothing, or a non-word separator + anything. */
const tail = fc.oneof(
  fc.constant(""),
  fc
    .tuple(fc.constantFrom(..." \t\n,.?!-'".split("")), fc.string())
    .map(([sep, rest]) => sep + rest)
)

const asciiLetters = fc
  .array(fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz".split("")), {
    minLength: 1,
    maxLength: 12,
  })
  .map((chars) => chars.join(""))

const isAux = (word: string) =>
  (AUXILIARIES as readonly string[]).includes(word.toLowerCase())

describe("isYesNoQuestion (Property 1)", () => {
  it("is total: returns a boolean and never throws for arbitrary strings", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.string({ unit: "grapheme" }),
          fc.string({ unit: "binary" }),
          fc.string({ minLength: 2000, maxLength: 5000 }),
          fc.constantFrom("", " ", "\n\t", "?!...", "🕯️👻", "\u0000")
        ),
        (input) => {
          expect(typeof isYesNoQuestion(input)).toBe("boolean")
        }
      )
    )
  })

  it("returns true when an auxiliary is the first whole word, in any case, after leading whitespace/punctuation", () => {
    fc.assert(
      fc.property(
        leadingJunk,
        auxiliary.chain((word) => withRandomCase(word)),
        tail,
        (junk, word, rest) => {
          expect(isYesNoQuestion(junk + word + rest)).toBe(true)
        }
      )
    )
  })

  it("returns false when the first word merely starts with an auxiliary's letters (island, dozen)", () => {
    fc.assert(
      fc.property(
        leadingJunk,
        auxiliary,
        asciiLetters,
        tail,
        (junk, prefix, suffix, rest) => {
          fc.pre(!isAux(prefix + suffix))
          expect(isYesNoQuestion(junk + prefix + suffix + rest)).toBe(false)
        }
      )
    )
    expect(isYesNoQuestion("island of the dead?")).toBe(false)
    expect(isYesNoQuestion("dozen spirits here?")).toBe(false)
  })

  it("returns false for any first word that is not an auxiliary", () => {
    fc.assert(
      fc.property(leadingJunk, asciiLetters, tail, (junk, word, rest) => {
        fc.pre(!isAux(word))
        expect(isYesNoQuestion(junk + word + rest)).toBe(false)
      })
    )
  })

  it("returns false when an auxiliary appears only after a non-auxiliary first word", () => {
    fc.assert(
      fc.property(asciiLetters, auxiliary, (word, aux) => {
        fc.pre(!isAux(word))
        expect(isYesNoQuestion(`${word} ${aux} there?`)).toBe(false)
      })
    )
  })

  it("returns false for empty, whitespace-only and punctuation-only strings", () => {
    fc.assert(
      fc.property(leadingJunk, (junk) => {
        expect(isYesNoQuestion(junk)).toBe(false)
      })
    )
    expect(isYesNoQuestion("")).toBe(false)
  })
})
