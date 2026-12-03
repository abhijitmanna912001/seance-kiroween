import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { SPIRITS } from "@/lib/spirits/catalog"
import { matchCategory, selectReply } from "@/lib/spirits/engine"

const spiritArb = fc.constantFrom(...SPIRITS)
const questionArb = fc.oneof(
  fc.string(),
  fc.constantFrom(
    "Do you love me?",
    "Is there an afterlife?",
    "What will happen tomorrow?",
    "Who are you?"
  )
)
const countArb = fc.nat({ max: 1000 })

describe("catalog", () => {
  it("gives every spirit at least 4 templates per category", () => {
    for (const spirit of SPIRITS) {
      for (const category of ["love", "death", "future", "generic"] as const) {
        const n = spirit.script.filter((t) => t.category === category).length
        expect(n, `${spirit.id} ${category}`).toBeGreaterThanOrEqual(4)
      }
    }
  })
})

describe("selectReply", () => {
  it("returns a template belonging to the question's category", () => {
    fc.assert(
      fc.property(spiritArb, questionArb, countArb, (spirit, q, count) => {
        const reply = selectReply(spirit, q, count)
        expect(reply.category).toBe(matchCategory(q))
        expect(spirit.script).toContain(reply)
      })
    )
  })

  it("never repeats a template for consecutive exchange counts", () => {
    fc.assert(
      fc.property(spiritArb, questionArb, countArb, (spirit, q, count) => {
        const a = selectReply(spirit, q, count)
        const b = selectReply(spirit, q, count + 1)
        expect(b.id).not.toBe(a.id)
      })
    )
  })

  it("cycles through every template of the category", () => {
    fc.assert(
      fc.property(spiritArb, questionArb, (spirit, q) => {
        const category = matchCategory(q)
        const total = spirit.script.filter((t) => t.category === category)
        const seen = new Set(total.map((_, i) => selectReply(spirit, q, i).id))
        expect(seen.size).toBe(total.length)
      })
    )
  })

  it("is deterministic", () => {
    fc.assert(
      fc.property(spiritArb, questionArb, countArb, (spirit, q, count) => {
        expect(selectReply(spirit, q, count)).toBe(
          selectReply(spirit, q, count)
        )
      })
    )
  })
})
