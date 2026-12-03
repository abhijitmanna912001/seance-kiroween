"use client"

import type { CSSProperties } from "react"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { veilAtmosphere } from "@/lib/board/atmosphere"

/**
 * Page-level haunting driven by the veil. It is the lowest layer of the
 * page (-z-10 inside the main stacking context), so it paints behind every
 * piece of text and every control and never lowers their contrast.
 * Only opacity and transform change, and only when the veil value changes.
 */
export function SeanceAtmosphere() {
  const { veilThickness } = useSeanceStream()
  const { fog, vignetteScale, vignetteOpacity } = veilAtmosphere(veilThickness)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 animate-in overflow-hidden duration-1000 fade-in"
      style={
        {
          "--vignette-scale": vignetteScale,
          "--vignette-opacity": vignetteOpacity,
        } as CSSProperties
      }
    >
      <div className="fog-layer absolute inset-0" style={{ opacity: fog }}>
        <div className="animate-fog absolute -bottom-1/4 -left-1/4 h-3/4 w-3/2 rounded-full bg-[radial-gradient(closest-side,var(--veil),transparent)] opacity-70" />
        <div className="animate-fog absolute -top-1/4 -right-1/4 h-2/3 w-4/5 rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] opacity-40 [animation-delay:-19s]" />
      </div>
      <div className="vignette-layer" />
    </div>
  )
}
