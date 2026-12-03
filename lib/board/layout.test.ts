import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  BOARD_HEIGHT,
  BOARD_SLOTS,
  BOARD_WIDTH,
  DIGITS,
  LETTERS,
  REST_POSITION,
  WORDS,
  letterToPosition,
} from "@/lib/board/layout"

const ALL_KEYS = [...LETTERS, ...DIGITS, ...WORDS]

describe("letterToPosition", () => {
  it("never throws and always returns a defined position (any string)", () => {
    const anyString = fc.oneof(
      fc.string({ unit: "binary" }),
      fc.string({ unit: "grapheme" }),
      fc.string({ unit: "grapheme-composite" })
    )
    fc.assert(
      fc.property(anyString, (input) => {
        const position = letterToPosition(input)
        expect(position).toBeDefined()
        expect(Number.isFinite(position.x)).toBe(true)
        expect(Number.isFinite(position.y)).toBe(true)
        expect(["slot", "rest"]).toContain(position.kind)
      })
    )
  })

  it("survives lone surrogates and non-string input", () => {
    for (const input of ["\ud800", "\udc00x", "", " ", "\u0000", "🙂"]) {
      expect(letterToPosition(input).kind).toBe("rest")
    }
    expect(letterToPosition(undefined as unknown as string)).toEqual(
      REST_POSITION
    )
  })

  it("gives every letter, digit and word a distinct position", () => {
    const seen = new Set<string>()
    for (const key of ALL_KEYS) {
      const position = letterToPosition(key)
      expect(position.kind).toBe("slot")
      seen.add(`${position.x},${position.y}`)
    }
    expect(seen.size).toBe(ALL_KEYS.length)
    expect(BOARD_SLOTS).toHaveLength(ALL_KEYS.length)
  })

  it("keeps every slot inside the board", () => {
    for (const slot of BOARD_SLOTS) {
      expect(slot.x).toBeGreaterThan(0)
      expect(slot.x).toBeLessThan(BOARD_WIDTH)
      expect(slot.y).toBeGreaterThan(0)
      expect(slot.y).toBeLessThan(BOARD_HEIGHT)
    }
  })

  it("maps lowercase and uppercase to the same position", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_KEYS),
        fc.constantFrom("lower", "upper", "mixed"),
        (key, casing) => {
          const variant =
            casing === "lower"
              ? key.toLowerCase()
              : casing === "upper"
                ? key.toUpperCase()
                : key
                    .split("")
                    .map((c, i) => (i % 2 ? c.toLowerCase() : c.toUpperCase()))
                    .join("")
          expect(letterToPosition(variant)).toEqual(letterToPosition(key))
        }
      )
    )
  })

  it("sends spaces and punctuation to rest, and folds accents", () => {
    for (const ch of [" ", ".", ",", "!", "?", "—", "\n"]) {
      expect(letterToPosition(ch)).toEqual(REST_POSITION)
    }
    expect(letterToPosition("é")).toEqual(letterToPosition("e"))
  })
})
