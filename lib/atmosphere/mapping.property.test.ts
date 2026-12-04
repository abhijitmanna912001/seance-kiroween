import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  flickerPeriodS,
  glowAmplitude,
  glowCenter,
  veilToIntensity,
  vignetteOpacity,
  vignetteScale,
} from "@/lib/atmosphere/mapping"

// Expected values are written as literals on purpose. A test that imports the
// constants it checks would pass for any value of them.

const RUNS = { numRuns: 200 }

/** Any double, including NaN, +/-Infinity, -0 and extreme magnitudes. */
const anyDouble = fc.double({ noNaN: false, noDefaultInfinity: false })

/** Ordered pair a <= b of non-NaN doubles. Infinities are allowed. */
const orderedPair = fc
  .tuple(
    fc.double({ noNaN: true, noDefaultInfinity: false }),
    fc.double({ noNaN: true, noDefaultInfinity: false })
  )
  .map(([x, y]): [number, number] => (x <= y ? [x, y] : [y, x]))

const unitInterval = fc.double({ min: 0, max: 1, noNaN: true })
const orderedUnitPair = fc
  .tuple(unitInterval, unitInterval)
  .map(([x, y]): [number, number] => (x <= y ? [x, y] : [y, x]))

describe("veilToIntensity properties", () => {
  it("Property 1: always a number from 0 to 1, and deterministic", () => {
    fc.assert(
      fc.property(anyDouble, (veil) => {
        const intensity = veilToIntensity(veil)
        expect(Number.isNaN(intensity)).toBe(false)
        expect(intensity).toBeGreaterThanOrEqual(0)
        expect(intensity).toBeLessThanOrEqual(1)
        expect(veilToIntensity(veil)).toBe(intensity)
      }),
      RUNS
    )
  })

  it("Property 2: does not decrease as the veil thins", () => {
    fc.assert(
      fc.property(orderedPair, ([thin, thick]) => {
        expect(veilToIntensity(thin)).toBeGreaterThanOrEqual(
          veilToIntensity(thick)
        )
      }),
      RUNS
    )
  })

  it("clamps out-of-range inputs to the end values", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 100, noNaN: true, noDefaultInfinity: false }),
        fc.double({ max: 0, noNaN: true, noDefaultInfinity: false }),
        (high, low) => {
          expect(veilToIntensity(high)).toBe(0)
          expect(veilToIntensity(low)).toBe(1)
        }
      ),
      RUNS
    )
  })

  it("is linear inside 0..100", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), (veil) => {
        expect(veilToIntensity(veil)).toBeCloseTo(1 - veil / 100, 10)
      }),
      RUNS
    )
  })
})

describe("derived atmosphere values (Property 3)", () => {
  // [name, fn, value at intensity 0, value at intensity 1]
  const rising = [
    ["vignetteOpacity", vignetteOpacity, 0.04, 0.22],
    ["glowCenter", glowCenter, 0.28, 0.32],
    ["glowAmplitude", glowAmplitude, 0.06, 0.23],
  ] as const
  const falling = [
    ["vignetteScale", vignetteScale, 1, 0.4],
    ["flickerPeriodS", flickerPeriodS, 6, 2.7],
  ] as const

  it.each(rising)(
    "%s stays within its bounds and does not fall",
    (_n, fn, lo, hi) => {
      fc.assert(
        fc.property(anyDouble, orderedUnitPair, (any, [a, b]) => {
          // Bounded for every input, including NaN and infinities.
          expect(fn(any)).toBeGreaterThanOrEqual(lo - 1e-12)
          expect(fn(any)).toBeLessThanOrEqual(hi + 1e-12)
          // Does not decrease as intensity rises.
          expect(fn(a)).toBeLessThanOrEqual(fn(b) + 1e-12)
        }),
        RUNS
      )
      expect(fn(0)).toBeCloseTo(lo, 10)
      expect(fn(1)).toBeCloseTo(hi, 10)
    }
  )

  it.each(falling)(
    "%s stays within its bounds and does not rise",
    (_n, fn, hi, lo) => {
      fc.assert(
        fc.property(anyDouble, orderedUnitPair, (any, [a, b]) => {
          expect(fn(any)).toBeGreaterThanOrEqual(lo - 1e-12)
          expect(fn(any)).toBeLessThanOrEqual(hi + 1e-12)
          expect(fn(a)).toBeGreaterThanOrEqual(fn(b) - 1e-12)
        }),
        RUNS
      )
      expect(fn(0)).toBeCloseTo(hi, 10)
      expect(fn(1)).toBeCloseTo(lo, 10)
    }
  )

  it("never lets the flicker period fall below the 2.63 s rate-cap limit", () => {
    fc.assert(
      fc.property(anyDouble, (value) => {
        expect(flickerPeriodS(value)).toBeGreaterThanOrEqual(2.63)
        expect(flickerPeriodS(veilToIntensity(value))).toBeGreaterThanOrEqual(
          2.63
        )
      }),
      RUNS
    )
  })

  it("never lets the vignette alpha pass 0.22", () => {
    fc.assert(
      fc.property(anyDouble, (value) => {
        expect(vignetteOpacity(value)).toBeLessThanOrEqual(0.22 + 1e-12)
        expect(vignetteOpacity(veilToIntensity(value))).toBeLessThanOrEqual(
          0.22 + 1e-12
        )
      }),
      RUNS
    )
  })

  it("treats a NaN intensity passed directly as calm (intensity 0)", () => {
    expect(vignetteOpacity(NaN)).toBeCloseTo(0.04, 10)
    expect(vignetteScale(NaN)).toBe(1)
    expect(glowCenter(NaN)).toBeCloseTo(0.28, 10)
    expect(glowAmplitude(NaN)).toBeCloseTo(0.06, 10)
    expect(flickerPeriodS(NaN)).toBe(6)
  })

  it("maps veil NaN to the calm end of every derived value", () => {
    const calm = veilToIntensity(NaN)
    expect(calm).toBe(0)
    expect(vignetteOpacity(calm)).toBeCloseTo(0.04, 10)
    expect(vignetteScale(calm)).toBe(1)
    expect(glowAmplitude(calm)).toBeCloseTo(0.06, 10)
    expect(flickerPeriodS(calm)).toBe(6)
  })
})
