// Feature: spirit-voices, Group 3: the darker theme
// **Validates: Requirements 12.3, 12.5, 13.1-13.9, 15.1, 15.2, 15.4, 15.5, 17.4**
//
// These tests read the shipped app/globals.css and the component sources, not
// copies. Bounds are written as literals on purpose, so a retune that makes the
// theme lighter again fails here.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { darkToken } from "@/lib/atmosphere/color-test-helpers"
import {
  baseRules,
  parseCss,
  readCss,
  reducedRules,
} from "@/lib/atmosphere/css-test-helpers"

const css = parseCss()
const raw = readCss()
const read = (path: string) => readFileSync(path, "utf8")
const token = (name: string) => darkToken(name, css)

/** The text of the .dark block only. */
function darkBlock(): string {
  const start = raw.indexOf("\n.dark {")
  return raw.slice(start, raw.indexOf("\n}\n", start))
}

/** Alpha of a `oklch(L C H / N%)` token, as a percentage. */
function alphaPct(name: string): number {
  const m = darkBlock().match(
    new RegExp(`--${name}:\\s*oklch\\([^/)]*/\\s*([\\d.]+)%\\)`)
  )
  if (!m) throw new Error(`token ${name} has no alpha`)
  return Number(m[1])
}

describe("dark surfaces", () => {
  it("the page background is near-black", () => {
    const [lightness, chroma] = token("background")
    expect(lightness).toBeLessThanOrEqual(0.1)
    expect(chroma).toBeLessThanOrEqual(0.02)
  })

  it.each(["card", "popover", "sidebar"])(
    "%s is dark and still visible against the page",
    (name) => {
      const [lightness] = token(name)
      const [page] = token("background")
      expect(lightness).toBeLessThanOrEqual(0.15)
      expect(lightness).toBeGreaterThanOrEqual(page + 0.02)
    }
  )

  it.each(["muted", "accent", "secondary", "sidebar-accent"])(
    "%s is darker than before and still distinct from the card",
    (name) => {
      const [lightness] = token(name)
      const [card] = token("card")
      expect(lightness).toBeLessThanOrEqual(0.22)
      expect(lightness).toBeGreaterThanOrEqual(card + 0.02)
    }
  )

  it("borders and the input outline are subtle", () => {
    expect(alphaPct("border")).toBeLessThanOrEqual(7)
    expect(alphaPct("sidebar-border")).toBeLessThanOrEqual(7)
    expect(alphaPct("input")).toBeLessThanOrEqual(10)
    expect(alphaPct("input")).toBeGreaterThan(alphaPct("border"))
  })

  it("the meter track is lighter than the card so the bar reads", () => {
    expect(token("veil")[0]).toBeGreaterThan(token("card")[0] + 0.05)
  })
})

describe("accents", () => {
  it("--ember is a defined red, outside the text colours", () => {
    const [lightness, chroma, hue] = token("ember")
    expect(hue).toBeGreaterThanOrEqual(20)
    expect(hue).toBeLessThanOrEqual(35)
    expect(chroma).toBeGreaterThanOrEqual(0.12)
    expect(lightness).toBeGreaterThanOrEqual(0.45)
    expect(lightness).toBeLessThanOrEqual(0.6)
    expect(raw).toMatch(/--color-ember:\s*var\(--ember\)/)
  })

  it("--primary stays a darker, desaturated violet, not red", () => {
    const [lightness, chroma, hue] = token("primary")
    expect(hue).toBeGreaterThanOrEqual(280)
    expect(hue).toBeLessThanOrEqual(300)
    expect(chroma).toBeLessThanOrEqual(0.15)
    expect(lightness).toBeLessThanOrEqual(0.45)
  })

  it("--destructive stays the text-safe red for errors", () => {
    expect(token("destructive")[0]).toBeGreaterThanOrEqual(0.65)
  })

  it("the glow tints toward ember and the thin veil overlay is ember", () => {
    const candle = baseRules(css, ".board-candle")[0].decls
    expect(candle["--haunt-glow-color"]).toContain("var(--ember)")
    expect(candle["--haunt-glow-color"]).not.toContain("var(--destructive)")
    expect(raw).toMatch(/var\(--ember\) 220%/)
  })

  it("--ember is defined once, in the .dark block", () => {
    expect(raw.match(/--ember\s*:/g)).toHaveLength(1)
    expect(darkBlock()).toMatch(/--ember:/)
  })
})

describe("fog and glow layers", () => {
  const fog = read("components/seance/seance-atmosphere.tsx")
  const veil = read("components/veil-screen/veil-atmosphere.tsx")

  /** The opacity-N utilities of every blob, in source order. */
  const opacities = (source: string) =>
    [...source.matchAll(/\bopacity-(\d+)\b/g)].map((m) => Number(m[1]))

  it("the fog blobs are at most half of the old 70 and 40", () => {
    const values = opacities(fog)
    expect(values).toHaveLength(2)
    expect(values[0]).toBeLessThanOrEqual(35)
    expect(values[1]).toBeLessThanOrEqual(20)
  })

  it("the three glow blobs are at most half of the old 25, 15 and 20", () => {
    const values = opacities(veil)
    expect(values).toHaveLength(3)
    expect(values[0]).toBeLessThanOrEqual(12)
    expect(values[1]).toBeLessThanOrEqual(7)
    expect(values[2]).toBeLessThanOrEqual(10)
  })

  it("no blob reaches a screen edge: none uses a negative inset", () => {
    // Blobs that spilled past the viewport lifted the edges and the gap rows
    // above the page background (the "lighter band").
    for (const source of [fog, veil]) {
      const blobs = source.match(/className="[^"]*radial-gradient[^"]*"/g) ?? []
      expect(blobs.length).toBeGreaterThanOrEqual(2)
      for (const blob of blobs) {
        expect(blob).not.toMatch(/(?:^|[\s"])-(?:top|left|right|bottom|inset)/)
      }
    }
  })

  it("the corner glow is ember, not the old orange chart token", () => {
    expect(veil).toContain("var(--ember)")
    expect(veil).not.toContain("--chart-3")
  })

  it("keeps fog density tied to the veil (inline opacity from veilAtmosphere)", () => {
    expect(fog).toContain("veilAtmosphere")
    expect(fog).toMatch(/style=\{\{ opacity: fog \}\}/)
  })
})

describe("surfaces no longer lift the page", () => {
  it("the log panel has a border but no lighter fill and no blur", () => {
    const layout = read("components/seance/seance-layout.tsx")
    expect(layout).toContain("lg:border")
    expect(layout).not.toMatch(/lg:bg-card/)
    expect(layout).not.toMatch(/backdrop-blur/)
    expect(layout).toContain("lg:bg-background/60")
    expect(layout).toContain("lg:sticky")
    expect(layout).toContain("lg:overflow-y-auto")
  })

  it("the board and the question field are opaque cards", () => {
    expect(read("components/seance/board.tsx")).not.toMatch(/bg-card\/\d+/)
    expect(read("components/seance/question-form.tsx")).not.toMatch(
      /bg-card\/\d+/
    )
    expect(read("components/seance/seance-skeleton.tsx")).not.toMatch(
      /bg-card\/\d+/
    )
  })
})

describe("haunting invariants survive the theme change", () => {
  it("still has exactly one vignette rule and one flicker keyframes block", () => {
    expect(baseRules(css, ".vignette-layer")).toHaveLength(1)
    expect(
      css.keyframes.filter((k) => k.name === "haunt-flicker")
    ).toHaveLength(1)
  })

  it("keeps the vignette alpha cap", () => {
    const mapping = read("lib/atmosphere/mapping.ts")
    const m = mapping.match(/export const VIGNETTE_ALPHA_CAP = ([\d.]+)/)
    expect(Number(m?.[1])).toBeLessThanOrEqual(0.22)
  })

  it("keeps every reduced-motion override", () => {
    const names = [
      ".animate-flicker",
      ".animate-drift",
      ".animate-pulse-glow",
      ".animate-planchette",
      ".animate-breathe",
      ".animate-fog",
      ".apparition-char",
      ".board-candle",
      ".board-glitch",
    ]
    for (const name of names) {
      expect(
        reducedRules(css, name).some((r) => r.decls.animation === "none"),
        name
      ).toBe(true)
    }
    for (const name of [".vignette-layer", ".fog-layer"]) {
      expect(
        reducedRules(css, name).some((r) => r.decls.transition === "none"),
        name
      ).toBe(true)
    }
  })

  it("keeps the controls above the vignette", () => {
    const form = read("components/seance/question-form.tsx")
    const board = read("components/seance/ouija-board.tsx")
    const atmosphere = read("components/seance/seance-atmosphere.tsx")
    expect(atmosphere).toContain("z-20")
    expect(form).toMatch(/\bz-30\b/)
    expect(board).toMatch(/\bz-30\b/)
  })
})
