import { describe, expect, it } from "vitest"

import { ANSWER_LISTS, type AnswerCategory } from "@/lib/board/answer-lists"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
const LIST_CATEGORIES: AnswerCategory[] = [
  "harm",
  "presence",
  "escape",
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
const DEATH_LISTS: AnswerCategory[] = [
  "death-why",
  "death-who",
  "death-how",
  "death-when",
  "death-where",
]
const ALL_CATEGORIES: AnswerCategory[] = [...LIST_CATEGORIES, "own-name"]
const RESERVED = ["YES", "NO", "GOODBYE"]
// Written as literals on purpose: a list that drifts from the catalog fails.
const OWN_NAMES = {
  morwenna: "MORWENNA",
  ambrose: "AMBROSE",
  lucinda: "LUCINDA",
} as const

describe("ANSWER_LISTS", () => {
  // Validates: Requirements 5.2, 5.9
  it.each(SPIRITS)(
    "%s has nineteen categories: 8+ distinct entries (12+ for generic), one for own-name",
    (id) => {
      const lists = ANSWER_LISTS[id]
      expect(lists).toBeDefined()
      expect(Object.keys(lists).sort()).toEqual([...ALL_CATEGORIES].sort())
      for (const category of LIST_CATEGORIES) {
        const entries = lists[category]
        const minimum = category === "generic" ? 12 : 8
        expect(
          new Set(entries).size,
          `${id}.${category}`
        ).toBeGreaterThanOrEqual(minimum)
      }
      expect(lists["own-name"], `${id}.own-name`).toHaveLength(1)
    }
  )

  // Validates: Requirements 5.3, 5.4
  it("every entry is A-Z with single spaces, 1-2 words, max 12 chars, not reserved, unique in its list", () => {
    for (const id of SPIRITS) {
      for (const category of ALL_CATEGORIES) {
        const entries = ANSWER_LISTS[id][category]
        expect(new Set(entries).size, `${id}.${category}`).toBe(entries.length)
        for (const entry of entries) {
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

  // Validates: Requirements 4.2, 4.4
  it.each(SPIRITS)("%s own-name is the spirit's first name", (id) => {
    expect(ANSWER_LISTS[id]["own-name"]).toEqual([OWN_NAMES[id]])
  })

  // Validates: Requirement 5.6
  it.each(SPIRITS)(
    "%s has 3+ entries in each list that no other spirit uses anywhere",
    (id) => {
      const others = new Set(
        SPIRITS.filter((s) => s !== id).flatMap((s) =>
          ALL_CATEGORIES.flatMap((c) => ANSWER_LISTS[s][c])
        )
      )
      for (const category of LIST_CATEGORIES) {
        const unique = ANSWER_LISTS[id][category].filter(
          (entry) => !others.has(entry)
        )
        expect(unique.length, `${id}.${category}`).toBeGreaterThanOrEqual(3)
      }
    }
  )

  // Validates: Requirement 5.5
  it("keeps none of the old filler entries", () => {
    const filler = [
      "INDEED",
      "QUITE SO",
      "PERHAPS",
      "MOST PROPER",
      "HONEY",
      "SUGAR",
      "DARLING",
      "HEE HEE",
      "SING IT",
      "REGRETTABLY",
      "A FISHERMAN",
    ]
    const all = SPIRITS.flatMap((id) =>
      ALL_CATEGORIES.flatMap((c) => ANSWER_LISTS[id][c])
    )
    for (const word of filler) expect(all).not.toContain(word)
  })
  // Validates: Requirements 22.2, 24.3(c). Literals on purpose.
  it("no generic list holds an entry that reads as a non-answer", () => {
    const banned = [
      "SALT",
      "HUSH",
      "DEEPER",
      "BONES",
      "TIDE KNOWS",
      "LISTEN",
      "SINK",
      "BLACK SEA",
      "BREATHLESS",
      "NO AIR",
      "ASHES",
      "CRAPE",
      "ALAS",
      "DUST",
      "WORMS",
      "MOURNING",
      "EMBALMED",
      "THE VEIL",
      "SHROUD",
      "SILENCE",
      "CURTAIN",
      "DEAD AIR",
      "RED LIPS",
      "MUTE",
      "TORCH SONG",
      "VELVET",
      "STATIC",
      "LAST DRINK",
      "ECHO",
      "DIM LIGHTS",
    ]
    for (const id of SPIRITS) {
      for (const word of banned) {
        expect(ANSWER_LISTS[id].generic, `${id}: ${word}`).not.toContain(word)
      }
    }
  })
  // Validates: Requirement 20.4
  it.each(SPIRITS)("%s death lists share no entry with generic", (id) => {
    for (const category of DEATH_LISTS) {
      for (const entry of ANSWER_LISTS[id][category]) {
        expect(ANSWER_LISTS[id].generic, `${id}.${category}`).not.toContain(
          entry
        )
      }
    }
  })
  // Validates: Requirement 22.1
  it.each(SPIRITS)("%s generic starts from the shared menacing lines", (id) => {
    for (const line of [
      "SEEN YOU",
      "NOT ALONE",
      "YOU KNOW",
      "CLOSER",
      "I REMEMBER",
      "DONT LOOK",
      "ASK AGAIN",
    ]) {
      expect(ANSWER_LISTS[id].generic, `${id}: ${line}`).toContain(line)
    }
  })
})
