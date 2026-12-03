import { describe, expect, it } from "vitest"

import { ANSWER_LISTS, type AnswerCategory } from "@/lib/board/answer-lists"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
const CATEGORIES: AnswerCategory[] = [
  "warning",
  "place",
  "time",
  "person",
  "generic",
]
const RESERVED = ["YES", "NO", "GOODBYE"]

describe("ANSWER_LISTS", () => {
  // Validates: Requirements 3.2, 3.3
  it.each(SPIRITS)("%s has five categories with 4+ distinct entries", (id) => {
    const lists = ANSWER_LISTS[id]
    expect(lists).toBeDefined()
    for (const category of CATEGORIES) {
      const entries = lists[category]
      expect(entries, `${id}.${category}`).toBeDefined()
      expect(new Set(entries).size, `${id}.${category}`).toBeGreaterThanOrEqual(
        4
      )
    }
  })

  // Validates: Requirements 3.2, 3.3
  it("every entry is A-Z with single spaces, 1-2 words, max 12 chars, not reserved", () => {
    for (const id of SPIRITS) {
      for (const category of CATEGORIES) {
        for (const entry of ANSWER_LISTS[id][category]) {
          const where = `${id}.${category}: "${entry}"`
          expect(entry, where).toMatch(/^[A-Z]+( [A-Z]+)?$/)
          expect(entry, where).toBe(entry.trim())
          expect(entry.split(" ").length, where).toBeLessThanOrEqual(2)
          expect(entry.length, where).toBeLessThanOrEqual(12)
          expect(RESERVED, where).not.toContain(entry)
        }
      }
    }
  })

  // Validates: Requirement 3.6
  it.each(SPIRITS)("%s has an entry unique to that spirit", (id) => {
    const own = new Set(CATEGORIES.flatMap((c) => ANSWER_LISTS[id][c]))
    const others = new Set(
      SPIRITS.filter((s) => s !== id).flatMap((s) =>
        CATEGORIES.flatMap((c) => ANSWER_LISTS[s][c])
      )
    )
    const unique = [...own].filter((entry) => !others.has(entry))
    expect(unique.length).toBeGreaterThanOrEqual(1)
  })
})
