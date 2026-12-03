// Feature: seance-haunted-app, Property 8: Stream_Chunker concatenation round trip
// **Validates: Requirements 4.3**
// Requirements: 12.2
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { chunkText } from "@/lib/stream/chunker"

describe("Property 8: Stream_Chunker concatenation round trip", () => {
  it("joins back to the original for arbitrary binary strings", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        expect(chunkText(text).join("")).toBe(text)
      })
    )
  })

  it("joins back to the original for full Unicode strings", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (text) => {
        expect(chunkText(text).join("")).toBe(text)
      })
    )
  })

  it("joins back to the original for astral-plane code point strings", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0x10000, max: 0x10ffff }), {
          maxLength: 50,
        }),
        (points) => {
          const text = String.fromCodePoint(...points)
          expect(chunkText(text).join("")).toBe(text)
        }
      )
    )
  })

  it("returns no chunks for the empty string", () => {
    expect(chunkText("")).toEqual([])
  })
})
