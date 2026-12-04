import { readFileSync } from "node:fs"
import { veilAtmosphere } from "@/lib/board/atmosphere"
import { describe, expect, it } from "vitest"

function darkToken(name: string): [number, number, number] {
  const css = readFileSync("app/globals.css", "utf8")
  const block = css.slice(css.indexOf("\n.dark {"))
  const m = block.match(
    new RegExp(`--${name}:\\s*oklch\\(([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)`)
  )
  if (!m) throw new Error(`token ${name} not found`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function luminance([l, c, h]: [number, number, number]): number {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ].map((v) => Math.min(1, Math.max(0, v)))
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function ratio(fg: string, bg: string): number {
  const a = luminance(darkToken(fg))
  const b = luminance(darkToken(bg))
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

describe("dark theme contrast (AA, 4.5:1)", () => {
  it.each([
    ["foreground", "card", "spirit name and reply text in exchange cards"],
    ["card-foreground", "card", "exchange card body"],
    ["muted-foreground", "card", "You asked label"],
    // Group 2 removed the visible "board spelled" label. The pairs that carried
    // it stay, because the same muted text is still used elsewhere (the empty
    // log message, the board's idle line) and nothing here is loosened.
    ["muted-foreground", "background", "muted text straight on the page"],
    ["muted-foreground", "muted", "muted text on a muted surface"],
    // spirit-voices: the Board_Word is large foreground text on the card.
    ["foreground", "card", "the Board_Word in the Spirit Log"],
    // The board's decorative spirit name uses text-glow on the card.
    ["glow", "card", "the spirit name above the board (text-glow)"],
    // Error text uses --destructive, which stays the text-safe red.
    ["destructive", "card", "error text on a card"],
    ["primary-foreground", "primary", "Begin a new séance button label"],
  ])("%s on %s (%s)", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })
})

// Non-text UI (borders, the focus ring, the meter bar) needs 3:1 (WCAG 1.4.11).
describe("dark theme contrast for non-text UI (3:1)", () => {
  it.each([
    ["ember", "card", "latest Board_Word border and meter bar on a card"],
    ["ember", "background", "ember glow against the page"],
    ["ring", "card", "focus ring on a card"],
    ["ring", "background", "focus ring on the page"],
  ])("%s on %s (%s)", (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3)
  })
})

// Worst case behind page text at veil 0: the fog layers (veil colour at
// fog * 0.7, glow at fog * 0.4) blend over the background. This test covers
// the fog only. The vignette now paints above the cards and the text, so it
// is not covered here; lib/atmosphere/contrast.test.ts checks every text and
// surface pair under the vignette at its alpha cap.
function srgb([l, c, h]: [number, number, number]): number[] {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ].map((v) => {
    const x = Math.min(1, Math.max(0, v))
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
  })
}
function lum(rgb: number[]): number {
  const lin = rgb.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  )
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}
function over(top: number[], alpha: number, base: number[]): number[] {
  return top.map((t, i) => t * alpha + base[i] * (1 - alpha))
}

describe("text over the fog at veil 0", () => {
  const fog = veilAtmosphere(0).fog
  const fogBg = over(
    srgb(darkToken("glow")),
    fog * 0.4,
    over(srgb(darkToken("veil")), fog * 0.7, srgb(darkToken("background")))
  )
  it.each(["foreground", "muted-foreground"])("%s stays AA", (name) => {
    const a = lum(srgb(darkToken(name)))
    const b = lum(fogBg)
    expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
})
