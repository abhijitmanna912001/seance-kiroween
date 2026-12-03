import type { SessionStatus } from "@/lib/session/types"

/** Veil thickness runs 100 (thick, calm) down to 0 (gone). */
export interface VeilAtmosphereLevels {
  /** 0 at full veil, 1 at none. */
  thinness: number
  /** Opacity of the fog layers. */
  fog: number
  /** Scale of the vignette layer. Smaller means a tighter vignette. */
  vignetteScale: number
  /** Opacity of the vignette layer, from VIGNETTE_MIN_OPACITY to VIGNETTE_MAX_OPACITY. */
  vignetteOpacity: number
  /** 0 to 1. Zero until the veil falls below the glitch threshold. */
  glitch: number
  /** 0 to 1. Zero until the veil falls below the flicker threshold. */
  flicker: number
}

/** Vignette darkness at full veil. */
export const VIGNETTE_MIN_OPACITY = 0.2
/** Vignette darkness cap, reached when the veil is gone. */
export const VIGNETTE_MAX_OPACITY = 0.6
const FLICKER_BELOW = 70
const GLITCH_BELOW = 45

export function clampVeil(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function ramp(veil: number, below: number): number {
  return Math.min(1, Math.max(0, (below - veil) / below))
}

export function veilAtmosphere(veilThickness: number): VeilAtmosphereLevels {
  const veil = clampVeil(veilThickness)
  const thinness = 1 - veil / 100
  return {
    thinness,
    fog: 0.2 + 0.3 * thinness,
    vignetteScale: 1 - 0.45 * thinness,
    vignetteOpacity:
      VIGNETTE_MIN_OPACITY +
      (VIGNETTE_MAX_OPACITY - VIGNETTE_MIN_OPACITY) * thinness,
    glitch: ramp(veil, GLITCH_BELOW),
    flicker: ramp(veil, FLICKER_BELOW),
  }
}

export type BoardPhase = "open" | "closing" | "closed"

export function boardPhase(
  sessionStatus: SessionStatus,
  veilThickness: number
): BoardPhase {
  if (sessionStatus === "closed") return "closed"
  if (sessionStatus === "closing" || clampVeil(veilThickness) <= 0) {
    return "closing"
  }
  return "open"
}
