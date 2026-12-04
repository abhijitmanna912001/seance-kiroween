/**
 * Pure mapping from veil thickness to the haunting atmosphere (vignette and
 * candle flicker). No React, DOM or lib/board imports. Every level, period
 * and the tint is a named constant here, so tuning never touches the logic.
 *
 * Veil thickness runs 100 (thick, calm) down to 0 (gone). Intensity runs the
 * other way: 0 at a thick veil, 1 at veil 0.
 */

/** Highest vignette alpha at any pixel. Bounded by the text contrast tests. */
export const VIGNETTE_ALPHA_CAP = 0.22
/** Vignette opacity at intensity 0. */
export const VIGNETTE_OPACITY_MIN = 0.04
/**
 * Vignette gradient radius at intensity 1, as a fraction of the viewport
 * (1 at intensity 0). Smaller means a tighter vignette. It sizes the gradient,
 * never the layer: the layer always covers the whole viewport.
 */
export const VIGNETTE_SCALE_MIN = 0.4
/** Percent of the gradient radius that stays clear of the vignette. */
export const VIGNETTE_CLEAR_STOP_PCT = 35

/** Board glow opacity center at intensity 0 and at intensity 1. */
export const GLOW_CENTER_CALM = 0.28
export const GLOW_CENTER_MAX = 0.32
/** Board glow flicker amplitude at intensity 0 and at intensity 1. */
export const GLOW_AMPLITUDE_CALM = 0.06
export const GLOW_AMPLITUDE_MAX = 0.23
/** Percent of the glow color that mixes toward the ember red at intensity 1. */
export const GLOW_TINT_MAX_PCT = 85

/** Flicker cycle length at intensity 0 and at intensity 1, in seconds. */
export const FLICKER_PERIOD_CALM_S = 6
/**
 * Shortest cycle. The five-ramp keyframes keep at most 3 ramps overlapping
 * any one-second window only while the period is at least about 2.63 s.
 */
export const FLICKER_PERIOD_MIN_S = 2.7

/** Lowest and highest glow opacity, derived so they follow the levels. */
export const FLICKER_OPACITY_FLOOR = GLOW_CENTER_MAX - GLOW_AMPLITUDE_MAX
export const FLICKER_OPACITY_PEAK = GLOW_CENTER_MAX + GLOW_AMPLITUDE_MAX

const VEIL_MAX = 100

/** Linear interpolation. `t` must already be within 0..1. */
function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** Clamp to 0..1. NaN becomes 0 (calm). */
function unit(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/**
 * 0 at a veil of 100 or more, 1 at a veil of 0 or less. NaN gives 0.
 * +Infinity clamps to 100 (intensity 0), -Infinity to 0 (intensity 1).
 */
export function veilToIntensity(veil: number): number {
  if (Number.isNaN(veil)) return 0
  const clamped = Math.min(VEIL_MAX, Math.max(0, veil))
  return 1 - clamped / VEIL_MAX
}

export function vignetteOpacity(intensity: number): number {
  return lerp(VIGNETTE_OPACITY_MIN, VIGNETTE_ALPHA_CAP, unit(intensity))
}

export function vignetteScale(intensity: number): number {
  return lerp(1, VIGNETTE_SCALE_MIN, unit(intensity))
}

export function glowCenter(intensity: number): number {
  return lerp(GLOW_CENTER_CALM, GLOW_CENTER_MAX, unit(intensity))
}

export function glowAmplitude(intensity: number): number {
  return lerp(GLOW_AMPLITUDE_CALM, GLOW_AMPLITUDE_MAX, unit(intensity))
}

export function flickerPeriodS(intensity: number): number {
  return lerp(FLICKER_PERIOD_CALM_S, FLICKER_PERIOD_MIN_S, unit(intensity))
}

export type HauntProperty =
  | "--haunt-intensity"
  | "--haunt-vignette-opacity"
  | "--haunt-vignette-scale"
  | "--haunt-vignette-clear"
  | "--haunt-glow-center"
  | "--haunt-glow-amplitude"
  | "--haunt-glow-tint"
  | "--haunt-flicker-period"

/** The CSS custom properties that drive the vignette and the glow. */
export function hauntProperties(
  veil: number
): Record<HauntProperty, string | number> {
  const intensity = veilToIntensity(veil)
  return {
    "--haunt-intensity": intensity,
    "--haunt-vignette-opacity": vignetteOpacity(intensity),
    "--haunt-vignette-scale": vignetteScale(intensity),
    "--haunt-vignette-clear": `${VIGNETTE_CLEAR_STOP_PCT}%`,
    "--haunt-glow-center": glowCenter(intensity),
    "--haunt-glow-amplitude": glowAmplitude(intensity),
    "--haunt-glow-tint": `${GLOW_TINT_MAX_PCT * intensity}%`,
    "--haunt-flicker-period": `${flickerPeriodS(intensity)}s`,
  }
}
