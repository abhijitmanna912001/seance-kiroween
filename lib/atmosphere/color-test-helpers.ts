import { parseCss, type ParsedCss } from "@/lib/atmosphere/css-test-helpers"

/** Colour and blur math for the atmosphere contrast tests (test-only). */

export type Oklch = [number, number, number]

/** Read an `oklch(l c h)` token from the `.dark` block of globals.css. */
export function darkToken(name: string, css: ParsedCss = parseCss()): Oklch {
  const value = css.rules
    .filter((r) => r.selectors.includes(".dark"))
    .map((r) => r.decls[`--${name}`])
    .find((v) => v !== undefined)
  if (!value) throw new Error(`token --${name} not found in .dark`)
  const m = value.match(/^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)/)
  if (!m) throw new Error(`token --${name} is not a plain oklch value`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** Gamma-encoded sRGB (0..1) of an OKLCH colour. */
export function toSrgb([l, c, h]: Oklch): number[] {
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

export function luminance(rgb: number[]): number {
  const lin = rgb.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  )
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

/** `top` at `alpha` composited over `base` (browsers blend in sRGB). */
export function over(top: number[], alpha: number, base: number[]): number[] {
  return top.map((t, i) => t * alpha + base[i] * (1 - alpha))
}

export function contrast(a: number[], b: number[]): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** CSS `color-mix(in oklab, a, b pct%)`: `pct` percent of `b`. */
export function mixOklab(a: Oklch, b: Oklch, pct: number): Oklch {
  const t = pct / 100
  const lab = (c: Oklch) => [
    c[0],
    c[1] * Math.cos((c[2] * Math.PI) / 180),
    c[1] * Math.sin((c[2] * Math.PI) / 180),
  ]
  const [la, aa, ba] = lab(a)
  const [lb, ab, bb] = lab(b)
  const l = la + (lb - la) * t
  const x = aa + (ab - aa) * t
  const y = ba + (bb - ba) * t
  return [l, Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI]
}

/** Complementary error function (Abramowitz and Stegun 7.1.26, 1.5e-7). */
export function erfc(x: number): number {
  const sign = x < 0 ? -1 : 1
  const z = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * z)
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
    t
  const erf = 1 - poly * Math.exp(-z * z)
  return 1 - sign * erf
}

/**
 * Coverage (0..1) of one inset box-shadow at `distancePx` inside the board
 * edge. An inset shadow with no offset is the area outside the box blurred
 * with a Gaussian of sigma = blur / 2. Spread moves the edge inward.
 */
export function insetShadowCoverage(
  distancePx: number,
  blurPx: number,
  spreadPx: number
): number {
  const sigma = blurPx / 2
  const value = 0.5 * erfc((distancePx - spreadPx) / (sigma * Math.SQRT2))
  return Math.min(1, Math.max(0, value))
}
