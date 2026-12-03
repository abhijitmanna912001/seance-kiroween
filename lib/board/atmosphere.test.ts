import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { boardPhase, veilAtmosphere } from "@/lib/board/atmosphere"

describe("veilAtmosphere", () => {
  it("stays bounded for any number", () => {
    fc.assert(
      fc.property(fc.double({ noNaN: false }), (veil) => {
        const a = veilAtmosphere(veil)
        for (const v of [a.thinness, a.glitch, a.flicker]) {
          expect(v).toBeGreaterThanOrEqual(0)
          expect(v).toBeLessThanOrEqual(1)
        }
        expect(a.vignetteScale).toBeGreaterThanOrEqual(0.55)
        expect(a.vignetteScale).toBeLessThanOrEqual(1)
        expect(a.fog).toBeGreaterThan(0)
        expect(a.fog).toBeLessThanOrEqual(1)
      })
    )
  })

  it("intensifies monotonically as the veil drops", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        (a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a]
          const thin = veilAtmosphere(lo)
          const thick = veilAtmosphere(hi)
          expect(thin.fog).toBeGreaterThanOrEqual(thick.fog)
          expect(thin.glitch).toBeGreaterThanOrEqual(thick.glitch)
          expect(thin.flicker).toBeGreaterThanOrEqual(thick.flicker)
          expect(thin.vignetteScale).toBeLessThanOrEqual(thick.vignetteScale)
        }
      )
    )
  })

  it("is calm at full veil and at its worst at zero", () => {
    expect(veilAtmosphere(100).glitch).toBe(0)
    expect(veilAtmosphere(100).flicker).toBe(0)
    expect(veilAtmosphere(0).glitch).toBe(1)
  })
})

describe("boardPhase", () => {
  it("derives the closing sequence from status and veil", () => {
    expect(boardPhase("open", 50)).toBe("open")
    expect(boardPhase("open", 0)).toBe("closing")
    expect(boardPhase("closing", 20)).toBe("closing")
    expect(boardPhase("closed", 0)).toBe("closed")
  })
})
