import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { darkToken } from "@/lib/atmosphere/color-test-helpers"
import {
  baseRules,
  flickerShape,
  maxRampsInWindow,
  parseCss,
  reducedRules,
  readCss,
} from "@/lib/atmosphere/css-test-helpers"
import {
  FLICKER_OPACITY_FLOOR,
  FLICKER_OPACITY_PEAK,
  FLICKER_PERIOD_CALM_S,
  FLICKER_PERIOD_MIN_S,
  GLOW_AMPLITUDE_CALM,
  GLOW_AMPLITUDE_MAX,
  GLOW_CENTER_CALM,
  GLOW_CENTER_MAX,
  GLOW_TINT_MAX_PCT,
  VIGNETTE_ALPHA_CAP,
  VIGNETTE_CLEAR_STOP_PCT,
  VIGNETTE_OPACITY_MIN,
  VIGNETTE_SCALE_MIN,
  flickerPeriodS,
  glowAmplitude,
  glowCenter,
} from "@/lib/atmosphere/mapping"

// These tests read the shipped app/globals.css. The mapping constants are
// imported only to detect copies of them in the CSS and to evaluate the
// keyframes; the properties checked here are about the CSS itself.

const css = parseCss()
const vignette = () => baseRules(css, ".vignette-layer")
const candle = () => baseRules(css, ".board-candle")

/** Whole-number-aware literal search: "6" must not match "0.6" or "16". */
function hasLiteral(text: string, value: number): boolean {
  const escaped = String(value).replace(".", "\\.")
  return new RegExp(`(?<![\\d.])${escaped}(?![\\d])`).test(text)
}

describe("one vignette rule", () => {
  it("defines .vignette-layer exactly once outside media queries", () => {
    expect(vignette()).toHaveLength(1)
  })

  it("never lets the vignette catch pointer events", () => {
    expect(vignette()[0].decls["pointer-events"]).toBe("none")
  })

  it("takes its opacity, radius, clear stop and shade from custom properties", () => {
    const d = vignette()[0].decls
    expect(d.opacity).toBe("var(--haunt-vignette-opacity, 0)")
    // Changed by spirit-voices (amends haunting-atmosphere Requirement 2.2):
    // the tighter look comes from the gradient radius, not from a transform.
    expect(d.background).toContain("var(--haunt-vignette-scale, 1)")
    expect(d.background).toContain("var(--haunt-vignette-clear)")
    expect(d.background).toContain("var(--haunt-shade)")
  })

  // The hard-edged band of the old build: the layer was `inset: -50%` and
  // scaled down to 0.4, so below a scale of 0.5 its box was smaller than the
  // screen and nothing was drawn outside it.
  it("always covers its clip wrapper: no scaling or shrinking of the box", () => {
    const d = vignette()[0].decls
    expect(d.position).toBe("absolute")
    expect(d.inset).toBe("0")
    for (const prop of [
      "transform",
      "scale",
      "width",
      "height",
      "top",
      "right",
      "bottom",
      "left",
      "margin",
      "zoom",
      "clip-path",
      "mask",
      "mask-image",
    ]) {
      expect(d[prop], `${prop} on .vignette-layer`).toBeUndefined()
    }
  })

  it("registers the radius as a number so it can ease, with a calm initial value", () => {
    const m = css.source.match(
      /@property\s+--haunt-vignette-scale\s*\{([^}]*)\}/
    )
    expect(m).not.toBeNull()
    expect(m![1]).toMatch(/syntax:\s*"<number>"/)
    expect(m![1]).toMatch(/initial-value:\s*1\b/)
    expect(
      css.source.match(/@property\s+--haunt-vignette-scale/g)
    ).toHaveLength(1)
  })

  it("is drawn from tokens, with no hard-coded colour", () => {
    const text = JSON.stringify([vignette()[0].decls, candle()[0].decls])
    expect(text).not.toMatch(
      /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(|\bblack\b|\bwhite\b/i
    )
  })

  it("no longer carries the old flicker or vignette hooks", () => {
    expect(css.source).not.toContain("board-flicker")
    expect(css.source).not.toContain("@keyframes candle")
    expect(css.source).not.toContain("--flicker")
    expect(css.source).not.toContain("--vignette-scale")
    expect(css.source).not.toContain("--vignette-opacity")
  })
})

describe("no tunable numbers in the CSS", () => {
  it("keeps the vignette levels out of the vignette rule", () => {
    const values = Object.values(vignette()[0].decls).join(" ")
    for (const n of [
      VIGNETTE_OPACITY_MIN,
      VIGNETTE_ALPHA_CAP,
      VIGNETTE_SCALE_MIN,
      VIGNETTE_CLEAR_STOP_PCT,
    ]) {
      expect(hasLiteral(values, n), `literal ${n} in .vignette-layer`).toBe(
        false
      )
    }
  })

  it("keeps the glow levels, periods and tint out of the glow rule and keyframes", () => {
    const keyframes = css.keyframes.find((k) => k.name === "haunt-flicker")!
    const values = [
      ...Object.values(candle()[0].decls),
      ...keyframes.frames.flatMap((f) => Object.values(f.decls)),
    ].join(" ")
    for (const n of [
      GLOW_CENTER_CALM,
      GLOW_CENTER_MAX,
      GLOW_AMPLITUDE_CALM,
      GLOW_AMPLITUDE_MAX,
      GLOW_TINT_MAX_PCT,
      FLICKER_PERIOD_CALM_S,
      FLICKER_PERIOD_MIN_S,
    ]) {
      expect(hasLiteral(values, n), `literal ${n} in glow CSS`).toBe(false)
    }
  })

  it("uses only neutral fallbacks (0, 0% or 1) for --haunt-* properties", () => {
    const fallbacks = [
      ...css.source.matchAll(/var\(--haunt-[a-z-]+\s*,\s*([^)]*)\)/g),
    ].map((m) => m[1].trim())
    for (const f of fallbacks) expect(["0", "0%", "1"]).toContain(f)
  })

  it("takes the flicker duration from --haunt-flicker-period, never a literal", () => {
    const animation = candle()[0].decls.animation
    expect(animation).toContain("haunt-flicker")
    expect(animation).toContain("var(--haunt-flicker-period)")
    expect(animation).not.toMatch(/(?<![\w-])\d*\.?\d+m?s\b/)
  })
})

describe("flicker keyframes", () => {
  const shape = () => flickerShape(css)

  it("animates opacity only", () => {
    const kf = css.keyframes.find((k) => k.name === "haunt-flicker")!
    for (const frame of kf.frames) {
      expect(Object.keys(frame.decls)).toEqual(["opacity"])
    }
    // flickerShape throws for any other property or form.
    expect(shape().length).toBeGreaterThanOrEqual(5)
  })

  it("loops without a jump: 0% and 100% have the same value", () => {
    const s = shape()
    expect(s[0].pct).toBe(0)
    expect(s[s.length - 1].pct).toBe(100)
    expect(s[0].k).toBe(s[s.length - 1].k)
  })

  it("stays between the floor and the peak at every intensity", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (i) => {
        for (const { k } of shape()) {
          expect(Math.abs(k)).toBeLessThanOrEqual(1)
          const value = glowCenter(i) + glowAmplitude(i) * k
          expect(value).toBeGreaterThanOrEqual(FLICKER_OPACITY_FLOOR - 1e-9)
          expect(value).toBeLessThanOrEqual(FLICKER_OPACITY_PEAK + 1e-9)
        }
      }),
      { numRuns: 100 }
    )
  })

  it("has at most 3 ramps overlapping any one-second window at every period", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (i) => {
        expect(
          maxRampsInWindow(shape(), flickerPeriodS(i))
        ).toBeLessThanOrEqual(3)
      }),
      { numRuns: 100 }
    )
    expect(maxRampsInWindow(shape(), FLICKER_PERIOD_MIN_S)).toBeLessThanOrEqual(
      3
    )
    expect(
      maxRampsInWindow(shape(), FLICKER_PERIOD_CALM_S)
    ).toBeLessThanOrEqual(3)
  })

  it("negative control: the check does flag a cycle that is too fast", () => {
    expect(maxRampsInWindow(shape(), 2.0)).toBeGreaterThan(3)
  })
})

describe("only opacity and transform animate", () => {
  it("limits transitions on the vignette and the glow to opacity, transform and the vignette radius", () => {
    for (const rule of [...vignette(), ...candle()]) {
      const transition =
        rule.decls.transition ?? rule.decls["transition-property"]
      if (transition === undefined) continue
      expect(transition).not.toMatch(/\ball\b/)
      const properties = transition
        .split(",")
        .map((part) => part.trim().split(" ")[0])
      for (const p of properties) {
        expect(["opacity", "transform", "--haunt-vignette-scale"]).toContain(p)
      }
    }
  })

  it("adds no filter, box-shadow or size animation to the keyframes", () => {
    const text = JSON.stringify(
      css.keyframes.find((k) => k.name === "haunt-flicker")
    )
    expect(text).not.toMatch(
      /filter|box-shadow|width|height|margin|inset|top|left/
    )
  })
})

describe("reduced motion", () => {
  it("switches off the flicker animation and the vignette transition", () => {
    const glow = reducedRules(css, ".board-candle")
    const layer = reducedRules(css, ".vignette-layer")
    expect(glow.some((r) => r.decls.animation === "none")).toBe(true)
    expect(layer.some((r) => r.decls.transition === "none")).toBe(true)
  })

  it("turns off every animation and transition the base rules declare", () => {
    for (const selector of [".vignette-layer", ".board-candle"]) {
      for (const base of baseRules(css, selector)) {
        for (const prop of ["animation", "transition"]) {
          if (base.decls[prop] === undefined) continue
          const overrides = reducedRules(css, selector).filter(
            (r) => r.decls[prop] === "none"
          )
          expect(overrides.length, `${selector} ${prop}`).toBeGreaterThan(0)
          // Same specificity, so the override must come later in the file.
          expect(Math.min(...overrides.map((r) => r.start))).toBeGreaterThan(
            base.start
          )
        }
      }
    }
  })

  it("keeps a static vignette: no reduced-motion rule hides or resets it", () => {
    for (const rule of reducedRules(css, ".vignette-layer")) {
      for (const prop of [
        "opacity",
        "transform",
        "display",
        "visibility",
        "background",
        "filter",
      ]) {
        expect(rule.decls[prop], `${prop} in reduced motion`).toBeUndefined()
      }
    }
  })

  it("keeps a static glow that still follows the veil", () => {
    const overrides = reducedRules(css, ".board-candle")
    const opacity = overrides.map((r) => r.decls.opacity).filter(Boolean)
    expect(opacity).toEqual(["var(--haunt-glow-center, 0)"])
    for (const r of overrides) {
      expect(
        r.decls.animation === undefined || r.decls.animation === "none"
      ).toBe(true)
    }
  })
})

describe("shade token", () => {
  // Changed by spirit-voices (amends haunting-atmosphere Requirement 2.3): the
  // shade is a very dark red, not a neutral, so the red grows with the veil.
  // It must stay darker than the page, so the vignette never lightens an edge.
  it("is a very dark red, darker than the page background", () => {
    const [lightness, chroma, hue] = darkToken("haunt-shade", css)
    const [pageLightness] = darkToken("background", css)
    expect(lightness).toBeLessThanOrEqual(0.12)
    expect(lightness).toBeLessThanOrEqual(pageLightness)
    expect(chroma).toBeGreaterThan(0.02)
    expect(chroma).toBeLessThanOrEqual(0.08)
    expect(hue).toBeGreaterThanOrEqual(15)
    expect(hue).toBeLessThanOrEqual(35)
  })

  it("is defined once, in the .dark block", () => {
    expect(readCss().match(/--haunt-shade\s*:/g)).toHaveLength(1)
    const dark = css.rules.filter((r) => r.selectors.includes(".dark"))
    expect(dark.some((r) => r.decls["--haunt-shade"] !== undefined)).toBe(true)
  })
})
