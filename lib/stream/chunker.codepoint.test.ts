// Feature: seance-haunted-app, Property 9: Stream_Chunker is one-code-point and surrogate-safe
// **Validates: Requirements 4.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { SPIRITS } from "@/lib/spirits/catalog"
import { chunkText } from "@/lib/stream/chunker"

const isSurrogate = (unit: number) => unit >= 0xd800 && unit <= 0xdfff

function assertOneCodePointAndSurrogateSafe(text: string) {
  for (const chunk of chunkText(text)) {
    expect(Array.from(chunk).length).toBe(1)
    if (chunk.length === 1 && isSurrogate(chunk.charCodeAt(0))) {
      // A lone surrogate chunk is only allowed if the input contained it.
      expect(text.includes(chunk)).toBe(true)
    }
  }
}

describe("Property 9: Stream_Chunker is one-code-point and surrogate-safe", () => {
  it("emits exactly one code point per chunk for arbitrary binary strings", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        assertOneCodePointAndSurrogateSafe(text)
      })
    )
  })

  it("never splits astral code points into lone surrogates", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0x10000, max: 0x10ffff }), {
          maxLength: 50,
        }),
        (points) => {
          const text = String.fromCodePoint(...points)
          const chunks = chunkText(text)
          expect(chunks).toHaveLength(points.length)
          for (const chunk of chunks) {
            expect(chunk.length).toBe(2)
            expect(Array.from(chunk).length).toBe(1)
          }
        }
      )
    )
  })

  it.each(SPIRITS.map((spirit) => [spirit.id, spirit.finalMessage]))(
    "emits one code point per chunk for the %s finalMessage",
    (_id, finalMessage) => {
      assertOneCodePointAndSurrogateSafe(finalMessage)
    }
  )
})
