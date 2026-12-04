# Design Document

> **Amended by `spirit-voices` (Group 3).** Three things changed, and the text below is kept for the record with each item marked superseded: (1) the Vignette no longer tightens by scaling its box. A box scaled below 0.5 became smaller than the screen and drew a hard-edged rectangle (the "lighter band"), so the box now always fills the viewport and the tighter look comes from the gradient radius, `--haunt-vignette-scale`, which is a registered number so it still eases; (2) the Vignette shade is a very dark red (`oklch(0.06 0.04 25)`), not a near-neutral, so the red deepens as the veil thins, and it stays darker than the page background; (3) the glow tints toward the new `--ember` token, up to 85% (`GLOW_TINT_MAX_PCT`), instead of `--destructive` at 40%. The theme tokens are much darker, so the contrast expectations were re-checked with the same 4.5:1 threshold and none was lowered. The alpha cap (0.22), the single vignette, the single flicker, reduced motion and the z-order of the controls are unchanged.

## Overview

Haunting atmosphere replaces the current veil-driven vignette and flicker with one Vignette and one Candle_Flicker, both driven from a new pure mapping in `lib/atmosphere/mapping.ts`. The page sets a few CSS custom properties from Veil_Thickness and CSS does all the animation. This document starts with what the page does today, because the new design only matters if the result looks different.

## What the page does today

Read from `app/globals.css`, `components/seance/seance-atmosphere.tsx`, `components/seance/ouija-board.tsx` and `lib/board/atmosphere.ts`.

| Effect | Where | Behavior now |
| --- | --- | --- |
| Page vignette | `SeanceAtmosphere`, `.vignette-layer`, fixed, `-z-10` | Radial gradient from transparent to `var(--background)`, scaled from 1 to 0.55 and faded in from opacity 0.2 to 0.6 as the veil thins. It paints behind every card and control. |
| Board vignette | `OuijaBoard`, a second `.vignette-layer` inside the board stage | Same gradient and the same colors, clipped to the board. |
| Face flicker | `.board-flicker` wrapper around `BoardFace` | Dims the letters in two bursts per cycle (down to 0.55 and to 0.4 at the extreme). The cycle shortens from 4.5 s to 2 s. Starts only below veil 70. |
| Glow | `.board-candle` | Inset `--glow` shadow, opacity 0.2 to 0.42, 5.3 s cycle. **The same at every veil value.** |
| Static page gradient | `VeilAtmosphere` on every page including `/seance` | A fixed radial gradient from transparent to `var(--background)`. |

### Is the current page visibly different between veil 100 and veil 10?

Only slightly, and the vignette is the weak part.

- The dark theme `--background` is `oklch(0.14 0.02 300)`. Both vignettes fade to exactly that color. The page behind the cards already is that color, so the page vignette changes nothing except dimming the two fog blobs near the edges. The cards, the board and the log sit above it and are not darkened at all.
- The board vignette uses the same color on a board whose card color is `oklch(0.212 0.019 322)`. It does darken the board edges, but only a little, and it is clipped to the board.
- The face flicker is the one visible veil-driven effect. It is also the riskiest one. At veil 10 (`flicker` 0.86) its keyframes make 5 opacity changes in a 2.35 s cycle, three of them within about 0.1 s, so it breaks the 3-per-second limit of Requirement 3.
- The glow, the effect named "board glow brightness" in the brief, does not react to the veil at all.

So a screenshot at veil 10 differs from veil 100 mostly by a slightly dimmer face and a tighter edge shade on a near-black background. That is not obvious. A stronger change is needed, and this design makes these changes:

1. **The vignette moves above the cards.** It paints over the board, the veil meter and the log, so the edge darkening is visible on the surfaces people look at. It stays below the three Interactive_Controls.
2. **The vignette gets its own darker, neutral shade token** (`--haunt-shade`, near black, no hue) instead of fading to `--background`. Edges lose the purple cast as the veil thins, which is the desaturation from the brief.
3. **The vignette tightens a lot more.** The clear center shrinks from the whole screen (scale 1) to about 40% of that (scale 0.4). Today it only shrinks to 0.55.
4. **The glow becomes the flicker.** Its amplitude grows from 0.06 to 0.23, its center rises, its cycle shortens from 6 s to 2.7 s, and its color shifts from `--glow` toward `--destructive`. At veil 100 it is today's gentle candle. At veil 10 it gutters deeply and turns reddish.
5. **The flicker is rewritten to obey the limit.** Five irregular ramps per cycle, with the cycle never shorter than 2.7 s, so at most 3 ramps overlap any one-second window.

### The honest limit on vignette strength

A vignette above text lowers the contrast of that text, because it darkens the text and its background by the same alpha. Measured with the contrast math of `lib/contrast.test.ts` and a shade of about `oklch(0.06 0.02 300)`:

| Vignette alpha | `muted-foreground` on `card` | `foreground` on `card` | `muted-foreground` on `background` |
| --- | --- | --- | --- |
| 0 | 7.61 | 15.74 | 8.56 |
| 0.2 | 5.21 | 10.30 | 5.67 |
| 0.3 | 4.21 | 8.04 | 4.52 |
| 0.4 | 3.35 | 6.10 | 3.55 |

`muted-foreground` text falls below AA at about alpha 0.29. The Vignette_Alpha_Cap is therefore **0.22** (about 5.0:1 for the weakest pair). The old vignette could reach 0.6 only because it painted behind everything. The vignette gets its visible punch from tightness and the neutral shade, not from raw darkness. If this still reads as too subtle in a screenshot, the options are to accept lower contrast for `muted-foreground` text (rejected, it breaks the contrast tests) or to put the vignette behind the cards again (rejected, it does nothing visible).

## Architecture

```mermaid
flowchart LR
  V[veilThickness from useSeanceStream] --> M[lib/atmosphere/mapping.ts]
  M -->|inline CSS custom properties| A[SeanceAtmosphere]
  A --> VG[Vignette element]
  A --> R[root style on the board column]
  R --> G[.board-candle glow]
  CSS[globals.css keyframes and transitions] --> VG
  CSS --> G
```

Everything left of the CSS is a pure function of one number. React renders when the veil changes and never during an animation.

### `lib/atmosphere/mapping.ts` (new, pure)

```ts
export const VIGNETTE_ALPHA_CAP = 0.22
export const VIGNETTE_OPACITY_MIN = 0.04
export const VIGNETTE_SCALE_MIN = 0.4
export const GLOW_CENTER_CALM = 0.28
export const GLOW_CENTER_MAX = 0.32
export const GLOW_AMPLITUDE_CALM = 0.06
export const GLOW_AMPLITUDE_MAX = 0.23
export const FLICKER_PERIOD_CALM_S = 6
export const FLICKER_PERIOD_MIN_S = 2.7
export const FLICKER_OPACITY_FLOOR = 0.09
export const FLICKER_OPACITY_PEAK = 0.55
export const GLOW_TINT_MAX_PCT = 40 // glow to destructive mix at intensity 1
export const VIGNETTE_CLEAR_STOP_PCT = 35 // transparent stop of the gradient

export function veilToIntensity(veil: number): number
export function vignetteOpacity(intensity: number): number // 0.04 to 0.22
export function vignetteScale(intensity: number): number // 1 to 0.4
export function glowCenter(intensity: number): number // 0.28 to 0.32
export function glowAmplitude(intensity: number): number // 0.06 to 0.23
export function flickerPeriodS(intensity: number): number // 6 to 2.7
export function hauntProperties(veil: number): Record<`--haunt-${string}`, string | number>
```

- `veilToIntensity(v)` is `NaN -> 0`, otherwise `1 - clamp(v, 0, 100) / 100`. It does not import `clampVeil`, so the module stays free of `lib/board`.
- Each derived function clamps its input to 0..1 and interpolates linearly between its calm and max constant. Opacity, center and amplitude rise with intensity. Scale and period fall.
- `hauntProperties(veil)` returns the custom property map: `--haunt-intensity`, `--haunt-vignette-opacity`, `--haunt-vignette-scale`, `--haunt-glow-center`, `--haunt-glow-amplitude`, `--haunt-glow-tint` (`GLOW_TINT_MAX_PCT * intensity`, with a `%` unit), `--haunt-vignette-clear` (`VIGNETTE_CLEAR_STOP_PCT`, with a `%` unit) and `--haunt-flicker-period` (with an `s` unit). Every level, period and the tint therefore live in named constants, and the CSS holds no tunable number except the keyframe positions and shape factors. One function means one place that the component and the tests agree on.
- `FLICKER_OPACITY_FLOOR` equals `GLOW_CENTER_MAX - GLOW_AMPLITUDE_MAX` and `FLICKER_OPACITY_PEAK` equals `GLOW_CENTER_MAX + GLOW_AMPLITUDE_MAX`. A unit test pins that identity, so changing one constant cannot silently break the bounds.

Values at the two screenshot points:

| Veil | Intensity | Vignette opacity | Vignette scale | Glow center | Glow amplitude | Glow range | Period |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | 0 | 0.040 | 1.00 | 0.280 | 0.060 | 0.22 to 0.34 | 6.00 s |
| 10 | 0.9 | 0.202 | 0.46 | 0.316 | 0.213 | 0.10 to 0.53 | 3.03 s |
| 0 | 1 | 0.220 | 0.40 | 0.320 | 0.230 | 0.09 to 0.55 | 2.70 s |

These meet Requirement 7: the opacity gap is 0.162 (at least 0.15), the scale ratio is 0.46 (at most 0.6), the amplitude ratio is 3.6 (at least 2.5) and the period ratio is 0.505 (at most 0.6).

### Components

**`SeanceAtmosphere`** (edited, still a Client Component). It reads `veilThickness` from `useSeanceStream()`, calls `hauntProperties(veilThickness)` and `veilAtmosphere(veilThickness)`, and returns a fragment of two siblings:

1. The fog wrapper, exactly as today (`fixed inset-0 -z-10`, `fog` opacity from `veilAtmosphere`). It no longer holds a vignette.
2. The Vignette: a clip wrapper `<div aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 overflow-hidden">` with one child `<div aria-hidden="true" data-haunt-vignette className="vignette-layer pointer-events-none" style={hauntProperties(veilThickness)} />`. The child is the oversized, scaled gradient layer and is the only element with `data-haunt-vignette` and `vignette-layer`.

There is no hook, no ref, no effect and no state, so the React Compiler rules hold. The output depends only on the veil, so the server and the first client render match.

**Where the glow reads its properties.** The glow needs the same custom properties. `OuijaBoard` already receives its levels through a `stageStyle` object. The design moves this to `hauntProperties(veilThickness)` there (the board already reads `veilThickness` through `veilAtmosphere(veilThickness)` in `board.tsx`). The properties are set on the board stage, so the `.board-candle` child inherits them. The Vignette sets them on its own element. Both calls use the same pure function, so they cannot disagree. `OuijaBoard` keeps `--glitch` for the glitch effect.

**`OuijaBoard`** (edited). Remove the inner `<div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"><div className="vignette-layer" /></div>`, the `.board-flicker` wrapper (render `<BoardFace />` directly), and the `--flicker` and `--vignette-scale` entries of `stageStyle`. `motionOn` still gates `board-glitch`. The Skip button gets `z-30`.

**`QuestionForm`** (edited, one class). The `<form>` gets `relative z-30` so the input and Ask button paint above the Vignette. Nothing else changes.

**`VeilAtmosphere`** (edited, one prop). It gets an optional `vignette` prop, default `true`. When `false` it omits the final `bg-[radial-gradient(ellipse_at_center,transparent_40%,var(--background)_100%)]` div. `app/seance/page.tsx` passes `vignette={false}`. The landing page, the error page and the not-found page keep today's look. This gives Requirement 6.2 without touching the shared look of the other pages.

### Stacking order inside `main` (`relative z-10`, a stacking context)

| Layer | z |
| --- | --- |
| Fog (SeanceAtmosphere, fixed) | -10 |
| Cards, board, veil meter, log, "Begin a new séance" | auto / 10 |
| Vignette (fixed, pointer-events none) | 20 |
| Question form (input, Ask), Skip button | 30 |

The Spirit_Log section is `lg:sticky`, which makes its own stacking context, but at z auto, so it stays under the Vignette. The Skip button is `absolute` inside a `relative` wrapper that is not a stacking context, so its `z-30` competes in the main context. The implementation must verify this in the browser, since a wrapper that creates a stacking context would trap the Skip button below the Vignette.

### CSS (`app/globals.css`)

**Token.** Add `--haunt-shade: oklch(0.05 0 0)` to the `.dark` block only, plus `--color-haunt-shade` in `@theme inline` if a utility is wanted. The existing `darkToken()` helper in `lib/contrast.test.ts` can read it. This is the only place a color function appears for this feature.

**Vignette.**

```css
.vignette-layer {
  position: absolute;
  background: radial-gradient(
    ellipse closest-side,
    transparent var(--haunt-vignette-clear, 35%),
    var(--haunt-shade) 100%
  );
  inset: -50%;
  transform: scale(var(--haunt-vignette-scale, 1));
  opacity: var(--haunt-vignette-opacity, 0.04);
  transition:
    transform 1.4s ease-out,
    opacity 1.4s ease-out;
}
```

The gradient's alpha at any pixel is at most `--haunt-vignette-opacity`, which the mapping caps at 0.22. The oversized `inset: -50%` layer is positioned inside the fixed clip wrapper described under `SeanceAtmosphere`, so it adds no scrollbar and no layout. The tests count `[data-haunt-vignette]` and `.vignette-layer` and expect 1 and 1 on the same node.

**Glow and flicker.** `.board-candle` keeps its box-shadow, with a tinted color, and drops its hard-coded cycle:

```css
.board-candle {
  --haunt-glow-color: color-mix(
    in oklab,
    var(--glow),
    var(--destructive) var(--haunt-glow-tint, 0%)
  );
  box-shadow:
    inset 0 0 28px 2px var(--haunt-glow-color),
    inset 0 0 90px var(--haunt-glow-color);
  opacity: var(--haunt-glow-center, 0.28);
  animation: haunt-flicker var(--haunt-flicker-period, 6s) ease-in-out infinite;
}
@keyframes haunt-flicker {
  0%   { opacity: calc(var(--haunt-glow-center) + var(--haunt-glow-amplitude) * 0.3); }
  18%  { opacity: calc(var(--haunt-glow-center) - var(--haunt-glow-amplitude)); }
  40%  { opacity: calc(var(--haunt-glow-center) + var(--haunt-glow-amplitude) * 0.6); }
  59%  { opacity: calc(var(--haunt-glow-center) - var(--haunt-glow-amplitude) * 0.4); }
  80%  { opacity: calc(var(--haunt-glow-center) + var(--haunt-glow-amplitude)); }
  100% { opacity: calc(var(--haunt-glow-center) + var(--haunt-glow-amplitude) * 0.3); }
}
```

The glow color changes only when the veil changes (the custom property is static), so no color animation runs. The old `@keyframes candle` and `@keyframes board-flicker` rules and the `.board-flicker` rule are deleted.

**Why this obeys the rate cap.** The keyframes have five ramps, starting at 0, 18, 40, 59 and 80 percent. The gaps are 18, 22, 19, 21 and 20 percent, so they are irregular. Any two consecutive gaps sum to at least 38 percent. At the shortest period of 2.7 s, 38 percent is 1.026 s, which is more than one second, so a one-second window cannot contain two whole ramps plus parts of both neighbors. At most 3 ramps overlap any one-second window. A brute-force check of this at 1 ms resolution gave a maximum of 3. This is also well inside the WCAG 2.3.1 limit of three flashes per second, because a flash needs a pair of opposing changes.

**Reduced motion.** Extend the existing `@media (prefers-reduced-motion: reduce)` block. `.board-candle` and `.vignette-layer` get `animation: none; transition: none`. The glow keeps `opacity: var(--haunt-glow-center)`, which replaces the current fixed `opacity: 0.3` rule. The vignette keeps its static opacity and scale. `.board-flicker` leaves the list because the rule is gone.

## Contrast model

The design adds three contrast tests next to the existing ones. They read tokens through the same `darkToken()` approach and add `--haunt-shade`.

1. **Vignette over text.** For every pair in {`foreground`, `muted-foreground`} on {`card`, `background`}, blend both with `--haunt-shade` at `VIGNETTE_ALPHA_CAP` and assert at least 4.5:1. A second test asserts that `vignetteOpacity(i) <= VIGNETTE_ALPHA_CAP` for generated `i`.
2. **Board letters under the glow, full strength.** The board face is `card` coloured, so the test blends `--glow` and the glow tinted toward `--destructive` (the `color-mix` result at `GLOW_TINT_MAX_PCT`) at the peak opacity over `card`, and asserts `foreground` at least 4.5:1. The peak is read from the shipped keyframes at intensity 1 (0.55). Measured: 4.67:1 for `glow` and 4.98:1 for the tinted glow. The margin is thin: the peak cannot rise much above 0.55 without failing this test.
3. **Board labels near an edge.** The nearest label to a board edge is GOODBYE (9.5 units from the bottom edge, 7.7 units to the top of its glyphs), not the YES slot assumed in an earlier draft. The test finds it from `BOARD_SLOTS` rather than assuming one. At the smallest board width of 320 px that is 24.6 px. The glow is two inset shadows (28 px blur with 2 px spread, and 90 px blur). An inset shadow fades as a Gaussian with sigma equal to half the blur, so its coverage at distance `d` is `0.5 * erfc((d - spread) / (sigma * sqrt(2)))`, and the two shadows combine as `1 - (1 - c1)(1 - c2)`. At GOODBYE that coverage is 0.33, an effective alpha of about 0.18, and `muted-foreground` keeps 5.48:1 on the tinted glow. The earlier linear model `1 - d / 90` was a poor fit (it gave 0.66 at this distance) and is not used. The Gaussian model is still an estimate of how browsers paint the shadow, so the browser check in task 8 must confirm the labels near the bottom edge look readable.

Today's board, for comparison, has no test for the glow at all, and its worst-case peak of 0.42 at full strength gives only 3.5:1 for `muted-foreground`, so this design is stricter than the current page.

## Testing

All tests run offline with Vitest in jsdom. fast-check runs at least 100 cases per property.

| Test file | Covers |
| --- | --- |
| `lib/atmosphere/mapping.test.ts` | Examples: 100 to 0, 0 to 1, NaN to 0, below 0, above 100, plus and minus Infinity. The floor and peak identities. The Requirement 7 thresholds. |
| `lib/atmosphere/mapping.property.test.ts` | For any double: intensity from 0 to 1. For `a <= b`: intensity of `a` at least intensity of `b`. For any intensity: every derived value in its bounds and monotonic. Same input, same output. |
| `lib/atmosphere/css.test.ts` | Reads `app/globals.css`. Parses the `haunt-flicker` keyframes and checks the keyframe values stay within floor and peak at generated intensities. Simulates one-second windows at 1 ms steps for generated periods and asserts at most 3 overlapping ramps. Checks that the reduced-motion block turns off `animation` and `transition` for `.board-candle` and `.vignette-layer`. |
| `lib/atmosphere/contrast.test.ts` | The three contrast tests above. |
| `components/seance/seance-atmosphere.test.tsx` | Renders the component at generated veil values. Asserts exactly one `[data-haunt-vignette]` and one `.vignette-layer`, the same node, `aria-hidden="true"`, `pointer-events-none`, and the custom properties equal `hauntProperties(veil)`. Asserts the fog wrapper is unchanged. |
| `components/seance/single-vignette.test.ts` | Source check: no file under `components`, `app` or `lib` other than `seance-atmosphere.tsx` and `globals.css` contains `vignette-layer`. |

## Existing tests

The 39 test files and 249 tests that pass today are the baseline. This is what the change does to them. The same list moves into `tasks.md` in the next step.

| Test | Needs an update? | Reason |
| --- | --- | --- |
| `lib/contrast.test.ts` | Comment only. Assertions unchanged. | The comment above "text over the fog at veil 0" says the vignette is "capped, behind content". The new vignette is above content. The comment is rewritten and points to the new vignette tests. The fog assertions still hold because `veilAtmosphere` is untouched. |
| `lib/board/atmosphere.test.ts` | No. | `veilAtmosphere`, `VIGNETTE_MAX_OPACITY` and the other exports stay as they are. The `vignetteScale` and `vignetteOpacity` fields are no longer read by the UI but remain in the module and its tests. Removing them would change `lib/board`, which this feature must not do. |
| `components/seance/board-sound.test.tsx` | No expected change. | It renders `Board`, which renders `OuijaBoard`. It does not select by class name, and the removed vignette and flicker wrapper are not part of its assertions. Re-run to confirm. |
| `components/seance/board.liveregion.property.test.ts`, `board.skip.property.test.ts`, `exchange-card.label.property.test.ts`, `poetic-reveal.pacing.property.test.ts`, `seance-client.cancellation.property.test.ts` | No expected change. | They test logic and text, not the removed elements. Re-run to confirm. |
| `app/api/ask/*.test.ts`, `components/sound/*.test.tsx`, other `lib/**` tests | No. | Unrelated to the files this feature changes. |

A grep for `vignette`, `board-flicker`, `board-candle` and `--flicker` across the test files finds no direct reference, so no test is expected to need an assertion change. If a test does fail, it is listed in `tasks.md` with its reason before the change is made.

## Risks and open points

- **Stacking.** The Skip button must really paint above the Vignette. This is checked in a browser during implementation. If a wrapper traps it, the fallback is to move the Vignette to `z-10` and give the board column `z-20`.
- **Subtle result.** The 0.22 alpha cap is a contrast limit. If the screenshot comparison between veil 100 and veil 10 is still too weak, the next lever is a larger tint of the glow and a tighter minimum scale, not more vignette alpha.
- **`board-glitch`.** It is outside this feature and unchanged. Its keyframes make four position jumps within about 0.2 s at its fastest. They move the board and do not change brightness, so they fall outside the Flicker_Rate_Cap, but they are worth a separate look.
- **Dead fields.** `vignetteScale` and `vignetteOpacity` in `veilAtmosphere` become unused by the UI. Removing them needs a change to `lib/board`, so they stay.
- **Edits beyond the CSS and `SeanceAtmosphere`.** The design needs one-line or small changes to `ouija-board.tsx`, `question-form.tsx`, `veil-atmosphere.tsx` and `app/seance/page.tsx`. They are listed in Requirement 6.5 for your review.
