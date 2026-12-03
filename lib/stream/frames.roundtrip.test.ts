// Feature: seance-haunted-app, Property 7: Stream_Frame round trip
// **Validates: Requirements 4.11, 4.12**
// Requirements: 12.4
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  decodeFrames,
  encodeFrame,
  type StreamFrame,
} from "@/lib/stream/frames"

// A single code point: binary (0-255, includes newlines and control chars),
// or any non-surrogate code point including astral-plane characters.
const codePoint = fc.oneof(
  fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  fc.constantFrom("\n", "\r", "\u2028", "\u2029", "\\", '"', "\u0000"),
  fc
    .integer({ min: 0, max: 0x10ffff - 0x800 })
    .map((n) => String.fromCodePoint(n < 0xd800 ? n : n + 0x800))
)

const chunkFrame = fc.record({
  type: fc.constant("chunk" as const),
  segment: fc.constantFrom("reply" as const, "final" as const),
  chunk: codePoint,
})

const doneFrame = fc.record({
  type: fc.constant("done" as const),
  segment: fc.constant("reply" as const),
  exchangeId: fc.string({ unit: "grapheme" }),
  veilThickness: fc.integer({ min: 0, max: 100 }),
  closing: fc.boolean(),
})

const boardFrame = fc.record({
  type: fc.constant("board" as const),
  answer: fc.oneof(
    fc.string({ unit: "grapheme" }),
    fc.string({ unit: "binary" }),
    fc.constantFrom("YES", "NO", "GOODBYE", "BEWARE", "LEAVE NOW", "COLD")
  ),
})

const frameArb: fc.Arbitrary<StreamFrame> = fc.oneof(
  { weight: 4, arbitrary: chunkFrame },
  { weight: 1, arbitrary: doneFrame },
  { weight: 2, arbitrary: boardFrame }
)

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function decodeSplit(bytes: Uint8Array, cuts: number[]): StreamFrame[] {
  const points = [
    ...new Set(cuts.map((c) => c % (bytes.length + 1)).concat(0, bytes.length)),
  ].sort((a, b) => a - b)
  const decoder = new TextDecoder()
  const frames: StreamFrame[] = []
  let rest = ""
  for (let i = 0; i < points.length - 1; i++) {
    const text = decoder.decode(bytes.slice(points[i], points[i + 1]), {
      stream: true,
    })
    const result = decodeFrames(rest + text)
    frames.push(...result.frames)
    rest = result.rest
  }
  const result = decodeFrames(rest + decoder.decode())
  frames.push(...result.frames)
  expect(result.rest).toBe("")
  return frames
}

describe("Property 7: Stream_Frame round trip", () => {
  it("decodes the original frames when bytes are split at arbitrary boundaries", () => {
    fc.assert(
      fc.property(
        fc.array(frameArb, { maxLength: 40 }),
        fc.array(fc.nat(), { maxLength: 30 }),
        (frames, cuts) => {
          const bytes = concat(frames.map(encodeFrame))
          const decoded = decodeSplit(bytes, cuts)

          expect(decoded).toEqual(frames)

          for (const segment of ["reply", "final"] as const) {
            const pick = (list: StreamFrame[]) =>
              list
                .filter((f) => f.type === "chunk" && f.segment === segment)
                .map((f) => (f.type === "chunk" ? f.chunk : ""))
            expect(pick(decoded)).toEqual(pick(frames))
          }
        }
      )
    )
  })

  it("decodes the original frames when delivered one byte at a time", () => {
    fc.assert(
      fc.property(fc.array(frameArb, { maxLength: 15 }), (frames) => {
        const bytes = concat(frames.map(encodeFrame))
        const cuts = Array.from({ length: bytes.length }, (_, i) => i)
        expect(decodeSplit(bytes, cuts)).toEqual(frames)
      })
    )
  })
})

// Feature: ouija-board-behavior, Property 6: Board_Frame round-trips through the Frame_Codec
// **Validates: Requirements 6.4, 17.5**
describe("Property 6: Board_Frame round-trips through the Frame_Codec", () => {
  it("decodes each single encoded frame back to the original", () => {
    fc.assert(
      fc.property(frameArb, (frame) => {
        const text = new TextDecoder().decode(encodeFrame(frame))
        const result = decodeFrames(text)
        expect(result.frames).toEqual([frame])
        expect(result.rest).toBe("")
      })
    )
  })

  it("decodes mixed board, chunk and done sequences split at arbitrary boundaries", () => {
    fc.assert(
      fc.property(
        fc.array(frameArb, { maxLength: 40 }),
        fc.array(fc.nat(), { maxLength: 30 }),
        (frames, cuts) => {
          const bytes = concat(frames.map(encodeFrame))
          expect(decodeSplit(bytes, cuts)).toEqual(frames)
        }
      )
    )
  })
})
