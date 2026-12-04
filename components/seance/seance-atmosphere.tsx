"use client"

import type { CSSProperties } from "react"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { hauntProperties } from "@/lib/atmosphere/mapping"
import { veilAtmosphere } from "@/lib/board/atmosphere"

/**
 * Page-level haunting driven by the veil, as two layers:
 *
 * - The fog sits at the bottom of the page (-z-10 inside the main stacking
 *   context), behind every piece of text and every control.
 * - The one and only Vignette sits above the cards, the board and the log
 *   (z-20) and below the question form and the Skip button (z-30). It darkens
 *   and tightens the screen edges as the veil thins. It is aria-hidden and
 *   ignores pointer events. Its alpha is capped by the mapping so text under
 *   it stays AA (see lib/atmosphere/contrast.test.ts).
 *
 * The veil value becomes CSS custom properties during render and CSS does
 * all the animation, so nothing re-renders per frame.
 */
export function SeanceAtmosphere() {
  const { veilThickness } = useSeanceStream()
  const { fog } = veilAtmosphere(veilThickness)
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 animate-in overflow-hidden duration-1000 fade-in"
      >
        <div className="fog-layer absolute inset-0" style={{ opacity: fog }}>
          <div className="animate-fog absolute bottom-[22%] left-[8%] h-1/2 w-[60%] rounded-full bg-[radial-gradient(closest-side,var(--veil),transparent)] opacity-30" />
          <div className="animate-fog absolute top-[10%] right-[10%] h-1/2 w-[45%] rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] opacity-15 [animation-delay:-19s]" />
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden"
      >
        <div
          aria-hidden="true"
          data-haunt-vignette
          className="vignette-layer pointer-events-none"
          style={hauntProperties(veilThickness) as CSSProperties}
        />
      </div>
    </>
  )
}
