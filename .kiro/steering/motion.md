---
inclusion: fileMatch
fileMatchPattern: "**/*.tsx"
---

# Motion rules

- Motion is a feature here, with three signature moments: the planchette gliding to each revealed letter, the veil thinning as veil thickness drops, and apparition-style materializing of Suspense fallbacks and the live reply row.
- Use the `motion` package (`motion/react`) for the planchette and orchestrated reveals. Use CSS keyframes for ambient effects.
- All motion respects `prefers-reduced-motion`. Replace movement with instant or simple opacity changes. CSS rules go in the `@media (prefers-reduced-motion: reduce)` block in `app/globals.css`, so they apply before hydration. JS motion reads `reducedMotion` from `useSeanceStream()`.
- Animate only `transform` and `opacity`. No layout-shifting animation. Known exceptions: the small apparition letters (`materialize`) also animate a `filter` blur, and `board-glitch` shifts and skews the board with `transform`.
- Board timing lives in one module, `lib/board/timing.ts` (glide, dwell, hesitation, word pause, reveal interval, 8 s cap). Do not scatter timing constants.

## Veil-driven layers

- **Source of truth:** `lib/atmosphere/mapping.ts` turns the veil into an intensity (0 at veil 100, 1 at veil 0; NaN gives 0). Every level, period and tint is a named constant there, so tuning touches only that file. Components set the `--haunt-*` CSS custom properties during render, and CSS does the animation. No per-frame React state, no `requestAnimationFrame`, no timers.
- **Fog and glitch:** `veilAtmosphere` in `lib/board/atmosphere.ts` drives the fog layer and the `--glitch` effect.
- **Vignette:** exactly one `.vignette-layer` (in `SeanceAtmosphere`, `data-haunt-vignette`). It sits above cards (`z-20`) and below the question form and the Skip button (`z-30`). It is `aria-hidden` and `pointer-events: none`. Its alpha is capped at 0.22 so text under it stays AA (`lib/atmosphere/contrast.test.ts`). Its box always fills the viewport and is never scaled (a scaled-down box left a hard-edged rectangle at a thin veil). It tightens through the gradient radius (`--haunt-vignette-scale`, a registered number property that eases) and darkens through `opacity`. Its shade is a very dark red, darker than the page, so the edges deepen toward red and never lighter.
- **Candle flicker:** exactly one flicker, `@keyframes haunt-flicker` on `.board-candle`. It animates `opacity` only, with five irregular ramps. At most 3 ramps may overlap any one-second window, so the period stays at 2.63 s or more (the constant is 2.7 s). The glow tints toward `--ember` (up to 85%) as the veil thins.
- The old `.board-flicker` and second vignette are gone. Do not add another vignette or flicker.
- CSS holds no tunable number except keyframe positions and shape factors. Fallbacks in `var(--haunt-*, x)` are neutral (`0`, `0%`, `1`).
