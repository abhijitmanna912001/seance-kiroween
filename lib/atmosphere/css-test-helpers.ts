import { readFileSync } from "node:fs"

/**
 * Test-only reader for `app/globals.css`. It parses top-level rules,
 * `@media` blocks, `@layer` blocks and `@keyframes`, enough for the haunting
 * atmosphere tests to read the shipped CSS instead of a copy of it.
 */

export type Rule = {
  selectors: string[]
  decls: Record<string, string>
  /** The `@media` prelude this rule sits in, or null. */
  media: string | null
  /** Offset of the rule in the comment-free source, for order checks. */
  start: number
}

export type Keyframes = {
  name: string
  /** Percent value to declarations. A `0%, 100%` selector yields two keys. */
  frames: { pct: number; decls: Record<string, string> }[]
}

export type ParsedCss = {
  source: string
  rules: Rule[]
  keyframes: Keyframes[]
}

export function readCss(): string {
  return readFileSync("app/globals.css", "utf8")
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length))
}

function matchingBrace(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++
    else if (text[i] === "}") {
      depth--
      if (depth === 0) return i
    }
  }
  throw new Error("unbalanced braces in CSS")
}

function parseDecls(body: string): Record<string, string> {
  const out: Record<string, string> = {}
  let depth = 0
  let current = ""
  const parts: string[] = []
  for (const ch of body) {
    if (ch === "(") depth++
    if (ch === ")") depth--
    if (ch === ";" && depth === 0) {
      parts.push(current)
      current = ""
    } else current += ch
  }
  parts.push(current)
  for (const part of parts) {
    const i = part.indexOf(":")
    if (i < 0) continue
    const prop = part.slice(0, i).trim()
    const value = part
      .slice(i + 1)
      .replace(/\s+/g, " ")
      .trim()
    if (prop) out[prop] = value
  }
  return out
}

function walk(
  text: string,
  base: number,
  media: string | null,
  into: ParsedCss
): void {
  let prelude = ""
  let preludeStart = 0
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === ";") {
      prelude = ""
      i++
      continue
    }
    if (ch !== "{") {
      if (prelude.trim() === "") preludeStart = base + i
      prelude += ch
      i++
      continue
    }
    const close = matchingBrace(text, i)
    const head = prelude.replace(/\s+/g, " ").trim()
    const body = text.slice(i + 1, close)
    if (head.startsWith("@media")) {
      walk(body, base + i + 1, head, into)
    } else if (head.startsWith("@layer")) {
      walk(body, base + i + 1, media, into)
    } else if (head.startsWith("@keyframes")) {
      const inner: ParsedCss = { source: "", rules: [], keyframes: [] }
      walk(body, 0, null, inner)
      into.keyframes.push({
        name: head.replace("@keyframes", "").trim(),
        frames: inner.rules.flatMap((r) =>
          r.selectors.map((s) => ({ pct: parseFloat(s), decls: r.decls }))
        ),
      })
    } else if (!head.startsWith("@")) {
      into.rules.push({
        selectors: head.split(",").map((s) => s.trim()),
        decls: parseDecls(body),
        media,
        start: preludeStart,
      })
    }
    prelude = ""
    i = close + 1
  }
}

export function parseCss(css: string = readCss()): ParsedCss {
  const source = stripComments(css)
  const parsed: ParsedCss = { source, rules: [], keyframes: [] }
  walk(source, 0, null, parsed)
  return parsed
}

export const REDUCED_MOTION = /prefers-reduced-motion:\s*reduce/

export function baseRules(css: ParsedCss, selector: string): Rule[] {
  return css.rules.filter(
    (r) => r.media === null && r.selectors.includes(selector)
  )
}

export function reducedRules(css: ParsedCss, selector: string): Rule[] {
  return css.rules.filter(
    (r) =>
      r.media !== null &&
      REDUCED_MOTION.test(r.media) &&
      r.selectors.includes(selector)
  )
}

/**
 * The flicker shape: for each keyframe, the factor `k` in
 * `calc(var(--haunt-glow-center, 0) + var(--haunt-glow-amplitude, 0) * k)`.
 * Throws if a keyframe is written in any other form.
 */
export function flickerShape(css: ParsedCss): { pct: number; k: number }[] {
  const kf = css.keyframes.find((k) => k.name === "haunt-flicker")
  if (!kf) throw new Error("@keyframes haunt-flicker not found")
  const pattern =
    /^calc\(var\(--haunt-glow-center(?:, 0)?\) \+ var\(--haunt-glow-amplitude(?:, 0)?\) \* (-?[\d.]+)\)$/
  return kf.frames
    .map(({ pct, decls }) => {
      const props = Object.keys(decls)
      if (props.length !== 1 || props[0] !== "opacity") {
        throw new Error(`keyframe ${pct}% animates ${props.join(", ")}`)
      }
      const m = decls.opacity
        .replace(/\( /g, "(")
        .replace(/ \)/g, ")")
        .match(pattern)
      if (!m) throw new Error(`keyframe ${pct}% has unexpected opacity`)
      return { pct, k: parseFloat(m[1]) }
    })
    .sort((a, b) => a.pct - b.pct)
}

/**
 * Count the ramps that overlap a one-second window, worst case over all
 * window positions, for a flicker of `periodS` seconds. A ramp is the span
 * between two consecutive keyframes whose factors differ.
 */
export function maxRampsInWindow(
  shape: { pct: number; k: number }[],
  periodS: number,
  windowS = 1,
  stepS = 0.001
): number {
  const ramps: [number, number][] = []
  for (let i = 0; i + 1 < shape.length; i++) {
    if (shape[i].k === shape[i + 1].k) continue
    ramps.push([
      (shape[i].pct / 100) * periodS,
      (shape[i + 1].pct / 100) * periodS,
    ])
  }
  let worst = 0
  for (let t = 0; t < periodS; t += stepS) {
    let count = 0
    for (const cycle of [-1, 0, 1]) {
      for (const [a, b] of ramps) {
        const from = a + cycle * periodS
        const to = b + cycle * periodS
        if (from < t + windowS && to > t) count++
      }
    }
    worst = Math.max(worst, count)
  }
  return worst
}
