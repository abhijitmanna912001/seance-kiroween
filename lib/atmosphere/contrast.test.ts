import { describe, expect, it } from "vitest"
import {
  contrast,
  darkToken,
  insetShadowCoverage,
  mixOklab,
  over,
  toSrgb,
} from "@/lib/atmosphere/color-test-helpers"
import {
  baseRules,
  flickerShape,
  parseCss,
} from "@/lib/atmosphere/css-test-helpers"
import {
  GLOW_TINT_MAX_PCT,
  VIGNETTE_ALPHA_CAP,
  glowAmplitude,
  glowCenter,
  vignetteOpacity,
} from "@/lib/atmosphere/mapping"
import { BOARD_SLOTS } from "@/lib/board/layout"

// WCAG AA for normal text. The vignette and the glow paint over text, so
// these tests blend them over every text and surface pair that can sit under
// them. Everything is read from the shipped CSS, except the constants that
// the CSS gets through custom properties.

const AA = 4.5
const css = parseCss()
const token = (name: string) => toSrgb(darkToken(name, css))

/** The vignette alpha at its strongest pixel, read from the CSS. */
function vignetteMaxAlpha(): number {
  const opacity = baseRules(css, ".vignette-layer")[0].decls.opacity
  const literal = Number(opacity)
  if (opacity !== undefined && opacity !== "" && Number.isFinite(literal)) {
    return literal
  }
  // Driven by --haunt-vignette-opacity: the mapping caps it.
  expect(vignetteOpacity(1)).toBeLessThanOrEqual(VIGNETTE_ALPHA_CAP + 1e-12)
  return VIGNETTE_ALPHA_CAP
}

describe("text under the vignette at its strongest", () => {
  const alpha = vignetteMaxAlpha()
  const shade = token("haunt-shade")

  it.each([
    ["foreground", "card"],
    ["foreground", "background"],
    ["card-foreground", "card"],
    ["muted-foreground", "card"],
    ["muted-foreground", "background"],
  ])("%s on %s stays AA", (fg, bg) => {
    const text = over(shade, alpha, token(fg))
    const surface = over(shade, alpha, token(bg))
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(AA)
  })
})

/** The brightest the glow gets, read from the flicker keyframes at veil 0. */
function peakGlowOpacity(): number {
  const shape = flickerShape(css)
  const kMax = Math.max(...shape.map((s) => s.k))
  return glowCenter(1) + glowAmplitude(1) * kMax
}

describe("board text under the glow", () => {
  const peak = peakGlowOpacity()
  const glow = darkToken("glow", css)
  const tinted = mixOklab(
    glow,
    darkToken("destructive", css),
    GLOW_TINT_MAX_PCT
  )
  const colors = [
    ["glow", toSrgb(glow)],
    ["glow tinted toward destructive", toSrgb(tinted)],
  ] as const

  it.each(colors)(
    "foreground letters stay AA under %s at full strength",
    (_name, color) => {
      // The board face is card coloured. Full strength is the worst case.
      const surface = over(color, peak, token("card"))
      expect(contrast(token("foreground"), surface)).toBeGreaterThanOrEqual(AA)
    }
  )

  // The glow is two inset shadows, 28px (spread 2px) and 90px. Their edge is
  // darkest and they fade with a Gaussian of sigma = blur / 2. The smallest
  // board is 320px wide. Each slot is measured from its nearest board edge to
  // the nearest edge of its glyph.
  const BOARD_W = 100
  const BOARD_H = 72
  const PX_PER_UNIT = 320 / BOARD_W
  function glyphHalfSize(key: string): number {
    const size = key === "GOODBYE" ? 3.6 : key.length > 1 ? 5 : 4.4
    return size / 2
  }
  const worst = BOARD_SLOTS.map((slot) => {
    const edge = Math.min(slot.x, BOARD_W - slot.x, slot.y, BOARD_H - slot.y)
    const distancePx = Math.max(0, edge - glyphHalfSize(slot.key)) * PX_PER_UNIT
    const coverage =
      1 -
      (1 - insetShadowCoverage(distancePx, 90, 0)) *
        (1 - insetShadowCoverage(distancePx, 28, 2))
    return { key: slot.key, distancePx, coverage }
  }).sort((a, b) => b.coverage - a.coverage)[0]

  it.each(colors)(
    "muted labels stay AA under %s at the slot nearest an edge",
    (_name, color) => {
      const effective = peak * worst.coverage
      const surface = over(color, effective, token("card"))
      expect(
        contrast(token("muted-foreground"), surface)
      ).toBeGreaterThanOrEqual(AA)
    }
  )

  it("finds the nearest slot from the real board layout", () => {
    expect(worst.coverage).toBeGreaterThan(0)
    expect(worst.coverage).toBeLessThan(1)
    expect(worst.distancePx).toBeGreaterThan(0)
  })
})
