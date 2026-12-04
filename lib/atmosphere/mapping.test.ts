import { describe, expect, it } from "vitest"
import {
  FLICKER_OPACITY_FLOOR,
  FLICKER_OPACITY_PEAK,
  flickerPeriodS,
  glowAmplitude,
  hauntProperties,
  veilToIntensity,
  vignetteOpacity,
  vignetteScale,
} from "@/lib/atmosphere/mapping"

// Expected values are literals, not imported constants.

describe("veilToIntensity", () => {
  it("is 0 at a thick veil and 1 at no veil", () => {
    expect(veilToIntensity(100)).toBe(0)
    expect(veilToIntensity(0)).toBe(1)
    expect(veilToIntensity(50)).toBe(0.5)
    expect(veilToIntensity(10)).toBeCloseTo(0.9, 10)
  })

  it("maps NaN to 0", () => {
    expect(veilToIntensity(NaN)).toBe(0)
  })

  it("clamps out-of-range values", () => {
    expect(veilToIntensity(150)).toBe(0)
    expect(veilToIntensity(1e9)).toBe(0)
    expect(veilToIntensity(-5)).toBe(1)
    expect(veilToIntensity(-1e9)).toBe(1)
  })

  it("clamps infinities to the nearest bound", () => {
    expect(veilToIntensity(Infinity)).toBe(0)
    expect(veilToIntensity(-Infinity)).toBe(1)
  })
})

describe("level identities", () => {
  it("derives the glow floor and peak from the levels", () => {
    expect(FLICKER_OPACITY_FLOOR).toBeCloseTo(0.09, 10)
    expect(FLICKER_OPACITY_PEAK).toBeCloseTo(0.55, 10)
  })
})

describe("visible difference between veil 100 and veil 10 (Requirement 7)", () => {
  const calm = veilToIntensity(100)
  const thin = veilToIntensity(10)

  it("opacity gap is at least 0.15", () => {
    expect(
      vignetteOpacity(thin) - vignetteOpacity(calm)
    ).toBeGreaterThanOrEqual(0.15)
  })
  it("scale ratio is at most 0.6", () => {
    expect(vignetteScale(thin) / vignetteScale(calm)).toBeLessThanOrEqual(0.6)
  })
  it("amplitude ratio is at least 2.5", () => {
    expect(glowAmplitude(thin) / glowAmplitude(calm)).toBeGreaterThanOrEqual(
      2.5
    )
  })
  it("period ratio is at most 0.6", () => {
    expect(flickerPeriodS(thin) / flickerPeriodS(calm)).toBeLessThanOrEqual(0.6)
  })
})

describe("hauntProperties", () => {
  it("returns every custom property with its unit at veil 100", () => {
    expect(hauntProperties(100)).toEqual({
      "--haunt-intensity": 0,
      "--haunt-vignette-opacity": 0.04,
      "--haunt-vignette-scale": 1,
      "--haunt-vignette-clear": "35%",
      "--haunt-glow-center": 0.28,
      "--haunt-glow-amplitude": 0.06,
      "--haunt-glow-tint": "0%",
      "--haunt-flicker-period": "6s",
    })
  })

  it("returns the max levels at veil 0", () => {
    const p = hauntProperties(0)
    expect(p["--haunt-intensity"]).toBe(1)
    expect(p["--haunt-vignette-opacity"]).toBeCloseTo(0.22, 10)
    expect(p["--haunt-vignette-scale"]).toBeCloseTo(0.4, 10)
    expect(p["--haunt-glow-center"]).toBeCloseTo(0.32, 10)
    expect(p["--haunt-glow-amplitude"]).toBeCloseTo(0.23, 10)
    // Raised from 40 by spirit-voices: the glow turns clearly red near veil 0.
    expect(p["--haunt-glow-tint"]).toBe("85%")
    expect(p["--haunt-flicker-period"]).toBe("2.7s")
  })

  it("is calm for NaN", () => {
    expect(hauntProperties(NaN)).toEqual(hauntProperties(100))
  })
})
