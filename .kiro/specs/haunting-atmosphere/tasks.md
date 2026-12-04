# Implementation Plan: Haunting Atmosphere

> **Amended by `spirit-voices` (Group 3).** Three things changed, and the text below is kept for the record with each item marked superseded: (1) the Vignette no longer tightens by scaling its box. A box scaled below 0.5 became smaller than the screen and drew a hard-edged rectangle (the "lighter band"), so the box now always fills the viewport and the tighter look comes from the gradient radius, `--haunt-vignette-scale`, which is a registered number so it still eases; (2) the Vignette shade is a very dark red (`oklch(0.06 0.04 25)`), not a near-neutral, so the red deepens as the veil thins, and it stays darker than the page background; (3) the glow tints toward the new `--ember` token, up to 85% (`GLOW_TINT_MAX_PCT`), instead of `--destructive` at 40%. The theme tokens are much darker, so the contrast expectations were re-checked with the same 4.5:1 threshold and none was lowered. The alpha cap (0.22), the single vignette, the single flicker, reduced motion and the z-order of the controls are unchanged.

## Overview

Implementation is bottom-up and in TypeScript, with no new dependencies. First the pure `lib/atmosphere/mapping.ts` module and its property tests, then the CSS token, keyframes and rules in `app/globals.css` with the tests that read that CSS, then the component edits (`SeanceAtmosphere`, `OuijaBoard`, `QuestionForm`, `VeilAtmosphere` and the seance page), then checkpoints, a manual browser check and a tuning pass.

The feature replaces the current veil-driven vignette and flicker with exactly one Vignette and one Candle_Flicker (see `design.md`). No task changes `lib/sound` or any file under `lib/board`. `veilAtmosphere` in `lib/board/atmosphere.ts` keeps driving the fog and is not touched.

Three constraints apply to every task and must be preserved in review:

1. **Tunable constants.** Every vignette level, glow level, flicker period, the glow tint and the vignette clear stop live in named constants in `lib/atmosphere/mapping.ts` and reach the CSS only through the `--haunt-*` custom properties. A tuning change touches only those constants. The CSS holds no tunable level, period or tint number. Only the keyframe positions and shape factors stay in CSS, and the rate-cap test guards them.
2. **React Compiler rules.** No `useMemo`, `useCallback` or `React.memo`, no refs read during render, no per-frame state, no timers for the effect.
3. **Theme tokens only.** The only new color function is the `--haunt-shade` token definition in the `.dark` block of `app/globals.css`.

Consult the Next.js docs in `node_modules/next/dist/docs/` before writing Next.js-specific code (see `AGENTS.md`).

The fast-check property tests for the correctness properties of `design.md` are required tasks. Other tests are required too unless marked `*`. A test is marked optional (`*`) only where it duplicates another test.

Baseline before any task: 39 test files and 249 tests pass (`npx vitest --run`). Requirement 7.3 uses a period ratio of 0.6 instead of the first proposal of 0.5. Reason, as recorded in `requirements.md`: the five-ramp keyframes keep at most 3 ramps overlapping a one-second window only while the period is at least about 2.63 s. The minimum period is 2.7 s. A linear period from 6 s to 2.7 s gives 3.03 s at veil 10, a ratio of 0.505. A ratio of 0.5 would need a minimum period of about 2.67 s, which leaves almost no margin above the limit, or a non-linear curve. Both were rejected.

## Tasks

- [x] 1. Implement the pure Intensity_Mapping module
  - [x] 1.1 Create `lib/atmosphere/mapping.ts`
    - Export these named constants and nothing hard-coded elsewhere: `VIGNETTE_ALPHA_CAP` (0.22), `VIGNETTE_OPACITY_MIN` (0.04), `VIGNETTE_SCALE_MIN` (0.4), `VIGNETTE_CLEAR_STOP_PCT` (35), `GLOW_CENTER_CALM` (0.28), `GLOW_CENTER_MAX` (0.32), `GLOW_AMPLITUDE_CALM` (0.06), `GLOW_AMPLITUDE_MAX` (0.23), `GLOW_TINT_MAX_PCT` (40), `FLICKER_PERIOD_CALM_S` (6), `FLICKER_PERIOD_MIN_S` (2.7)
    - Derive `FLICKER_OPACITY_FLOOR` as `GLOW_CENTER_MAX - GLOW_AMPLITUDE_MAX` and `FLICKER_OPACITY_PEAK` as `GLOW_CENTER_MAX + GLOW_AMPLITUDE_MAX`, so they cannot drift from the levels
    - Implement `veilToIntensity(veil)`: NaN returns 0, otherwise `1 - clamp(veil, 0, 100) / 100`. Do not import `clampVeil` or anything from `lib/board`
    - Implement `vignetteOpacity`, `vignetteScale`, `glowCenter`, `glowAmplitude` and `flickerPeriodS`: clamp the intensity to 0..1 and interpolate linearly between the calm and max constants
    - Implement `hauntProperties(veil)` returning `--haunt-intensity`, `--haunt-vignette-opacity`, `--haunt-vignette-scale`, `--haunt-vignette-clear` (with `%`), `--haunt-glow-center`, `--haunt-glow-amplitude`, `--haunt-glow-tint` (`GLOW_TINT_MAX_PCT * intensity`, with `%`) and `--haunt-flicker-period` (with `s`)
    - No imports from React, the DOM or `lib/board`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 5.8_

  - [x] 1.2 Write property test for Intensity_Mapping totality and bounds
    - Create `lib/atmosphere/mapping.property.test.ts`; use `fc.double()` including `NaN` and infinities, `numRuns >= 100`
    - **Property 1: Intensity is a number from 0 to 1 for every input, and the same input gives the same output**
    - **Validates: Requirements 1.1, 1.7, 9.1**

  - [x] 1.3 Write property test for Intensity_Mapping monotonicity
    - Add to `lib/atmosphere/mapping.property.test.ts`; pairs of non-NaN doubles with `a <= b`, assert `veilToIntensity(a) >= veilToIntensity(b)`
    - **Property 2: Intensity does not decrease as the veil thins**
    - **Validates: Requirements 1.3, 9.1**

  - [x] 1.4 Write property test for derived values
    - Add to `lib/atmosphere/mapping.property.test.ts`; generate intensities from 0 to 1 and pairs `a <= b`
    - Assert every derived value stays between its calm and max constant, that vignette opacity, glow center and glow amplitude do not decrease, that vignette scale and flicker period do not increase, and that `vignetteOpacity(i) <= VIGNETTE_ALPHA_CAP`
    - **Property 3: Derived atmosphere values are bounded and monotonic in Intensity**
    - **Validates: Requirements 1.8, 2.6, 3.3, 9.3**

  - [x] 1.5 Write unit tests for the mapping
    - Create `lib/atmosphere/mapping.test.ts`: 100 gives 0, 0 gives 1, NaN gives 0, values below 0 and above 100 clamp, `Infinity` gives 0 and `-Infinity` gives 1
    - Pin `FLICKER_OPACITY_FLOOR` and `FLICKER_OPACITY_PEAK` to the level constants
    - Assert the Requirement 7 thresholds on veil 10 versus veil 100: opacity gap at least 0.15, scale ratio at most 0.6, amplitude ratio at least 2.5, period ratio at most 0.6
    - Assert `hauntProperties` returns every `--haunt-*` key with the expected units
    - _Requirements: 1.2, 1.4, 1.5, 1.6, 7.1, 7.2, 7.3, 7.4, 9.2_

- [x] 2. Checkpoint: mapping
  - Run `npx vitest --run lib/atmosphere` and make sure the new tests pass. Ask the user if questions arise.

- [x] 3. Add the CSS token, vignette rules and flicker keyframes
  - [x] 3.1 Add the `--haunt-shade` token to `app/globals.css`
    - Add `--haunt-shade: oklch(0.05 0 0)` to the `.dark` block only. Optionally map `--color-haunt-shade` in `@theme inline`
    - _Requirements: 2.1, 2.3, 5.9_

  - [x] 3.2 Rewrite the `.vignette-layer` rule
    - Position it `absolute` and `inset: -50%` inside the fixed clip wrapper, with `radial-gradient(ellipse closest-side, transparent var(--haunt-vignette-clear, 35%), var(--haunt-shade) 100%)`, `transform: scale(var(--haunt-vignette-scale, 1))`, `opacity: var(--haunt-vignette-opacity, 0)` and a 1.4 s `ease-out` transition on `transform` and `opacity` only
    - The only `var()` fallbacks are neutral off values (`0`, `0%`, `1`), so no tunable number is duplicated in the CSS. They apply only before the properties are set, and a test enforces this
    - _Requirements: 2.1, 2.2, 2.3, 2.7, 2.8_

  - [x] 3.3 Rewrite `.board-candle` and add `@keyframes haunt-flicker`
    - Set `--haunt-glow-color` to `color-mix(in oklab, var(--glow), var(--destructive) var(--haunt-glow-tint, 0%))` and use it in the existing two inset shadows
    - Set `opacity: var(--haunt-glow-center, 0)` and `animation: haunt-flicker var(--haunt-flicker-period) ease-in-out infinite`
    - Add five ramps at 0, 18, 40, 59 and 80 percent (100 percent repeats 0), each `opacity: calc(var(--haunt-glow-center) + var(--haunt-glow-amplitude) * k)` with `k` of 0.3, -1, 0.6, -0.4 and 1
    - Delete `@keyframes candle`, `@keyframes board-flicker` and the `.board-flicker` rule
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 6.3_

  - [x] 3.4 Update the reduced-motion block
    - In `@media (prefers-reduced-motion: reduce)`: remove `.board-flicker` from the animation list, keep `.board-candle` there, set `.board-candle { opacity: var(--haunt-glow-center, 0.28) }` in place of the fixed `0.3`, and keep `.vignette-layer` in the transition list
    - Leave `.fog-layer`, `.board-glitch` and the other existing entries unchanged
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [x] 3.5 Write tests that read the shipped CSS
    - Create `lib/atmosphere/css.test.ts`, reading `app/globals.css` with `node:fs`
    - Parse the `haunt-flicker` keyframe percentages and values. For generated intensities, evaluate each keyframe opacity from the mapping and assert it stays within `FLICKER_OPACITY_FLOOR` and `FLICKER_OPACITY_PEAK`
    - For generated periods from `FLICKER_PERIOD_MIN_S` to `FLICKER_PERIOD_CALM_S`, simulate one-second windows at 1 ms steps over the wrapped cycle and assert that at most 3 ramps overlap any window
    - Assert the `prefers-reduced-motion: reduce` block sets `animation: none` for `.board-candle` and `transition: none` for `.vignette-layer`, and that no animation or transition this feature adds is missing from the block
    - Assert `board-flicker` and `@keyframes candle` no longer appear in the file, and that `.vignette-layer` and `.board-candle` use no `filter` and animate only `opacity` and `transform`
    - _Requirements: 3.1, 3.5, 3.6, 3.9, 4.1, 4.3, 4.5, 6.3, 9.4, 9.6_

  - [x] 3.6 Write contrast tests for the vignette and the glow
    - Create `lib/atmosphere/contrast.test.ts`, reusing the `darkToken` and colour-math approach of `lib/contrast.test.ts` (copy the helpers, do not edit that file's assertions) and reading `--haunt-shade`
    - Blend `foreground` and `muted-foreground` text and `card` and `background` backgrounds with `--haunt-shade` at `VIGNETTE_ALPHA_CAP` and assert at least 4.5:1 for each pair
    - Blend `--glow` at `FLICKER_OPACITY_PEAK` over `background` and assert `foreground` at least 4.5:1
    - Model the two inset shadows as Gaussians (sigma is half the blur) and find the slot nearest a board edge from `BOARD_SLOTS` (it is GOODBYE) at the smallest board width of 320 px. Assert `muted-foreground` at least 4.5:1 on `card` at that effective alpha, and `foreground` at least 4.5:1 under the glow at full strength
    - _Requirements: 2.6, 3.6, 8.2, 9.6_

- [x] 4. Checkpoint: CSS and its tests
  - Run `npx vitest --run lib/atmosphere lib/contrast.test.ts lib/board` and make sure everything passes. Ask the user if questions arise.

- [x] 5. Edit the components
  - [x] 5.1 Edit `components/seance/seance-atmosphere.tsx`
    - Keep `"use client"` and `useSeanceStream()`. Render a fragment with two siblings
    - The fog wrapper stays as today, still driven by `veilAtmosphere(veilThickness)`, but without the inner `.vignette-layer` and without the `--vignette-scale` and `--vignette-opacity` style entries
    - Add the Vignette: a clip wrapper `fixed inset-0 z-20 overflow-hidden pointer-events-none` with `aria-hidden="true"`, holding one child `<div aria-hidden="true" data-haunt-vignette className="vignette-layer pointer-events-none" style={hauntProperties(veilThickness)} />`
    - Update the component comment: the fog sits behind content and the Vignette sits above the cards and below the question form and Skip button
    - No hooks beyond `useSeanceStream`, no refs, no effects, no state
    - _Requirements: 2.1, 2.4, 2.5, 2.8, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1_

  - [x] 5.2 Edit `components/seance/ouija-board.tsx`
    - Remove the inner `<div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"><div className="vignette-layer" /></div>`
    - Remove the `.board-flicker` wrapper and render `<BoardFace registerGlow={registerGlow} />` directly
    - Replace `stageStyle` with `{ "--glitch": levels.glitch, ...hauntProperties(veilThickness) }` so `.board-candle` inherits the properties. Remove `--flicker` and `--vignette-scale`. `OuijaBoard` needs `veilThickness`: read it from `useSeanceStream()` or pass it from `Board`, whichever the current props allow with the smaller change
    - Keep `motionOn` gating `board-glitch`
    - Add `z-30` to the Skip button class list (stacking order only)
    - _Requirements: 2.5, 3.1, 3.7, 6.3, 6.5_

  - [x] 5.3 Edit `components/seance/question-form.tsx`
    - Add `relative z-30` to the `<form>` class list so the input and the Ask button paint above the Vignette. Nothing else changes
    - _Requirements: 2.5, 6.5_

  - [x] 5.4 Edit `components/veil-screen/veil-atmosphere.tsx` and `app/seance/page.tsx`
    - Add an optional `vignette` prop to `VeilAtmosphere`, default `true`. When `false`, omit the final `bg-[radial-gradient(ellipse_at_center,transparent_40%,var(--background)_100%)]` div
    - Pass `vignette={false}` from `app/seance/page.tsx`. Leave `app/page.tsx`, `app/error.tsx` and `app/not-found.tsx` unchanged so those pages look as they do today
    - _Requirements: 6.2, 6.5_

  - [x] 5.5 Write render tests for the Vignette
    - Create `components/seance/seance-atmosphere.test.tsx` (jsdom, wrap in the stream context as `board-sound.test.tsx` does). For generated veil values, assert exactly one `[data-haunt-vignette]` and one `.vignette-layer`, that they are the same node, that the node and its wrapper have `aria-hidden="true"` and the `pointer-events-none` class, and that its style properties equal `hauntProperties(veil)`
    - Assert the fog wrapper still renders with the `veilAtmosphere` opacity
    - _Requirements: 2.4, 5.1, 6.1, 9.5_

  - [x] 5.6 Write a source test for the single vignette
    - Create `components/seance/single-vignette.test.ts`: walk `app`, `components` and `lib` with `node:fs` and assert that `vignette-layer` appears only in `seance-atmosphere.tsx` and `app/globals.css`, that `board-flicker` appears nowhere, and that `seance-atmosphere.tsx` and `ouija-board.tsx` contain none of `useMemo`, `useCallback` and `React.memo`
    - _Requirements: 5.3, 6.1, 6.3, 6.6_

  - [ ]* 5.7 Write a render test that `OuijaBoard` contains no vignette
    - Render `OuijaBoard` through the existing `board-sound.test.tsx` setup and assert it holds no `.vignette-layer` and no `.board-flicker`. Optional because task 5.6 already checks the source for both
    - _Requirements: 6.1, 6.3_

- [x] 6. Fix the contrast test comment (no assertion changes)
  - Edit only the comment above "text over the fog at veil 0" in `lib/contrast.test.ts`. It currently says the vignette is "capped, behind content" and only moves the background toward itself. Rewrite it to say the fog assertion covers the fog layers only, and that the vignette now paints above content and is covered by `lib/atmosphere/contrast.test.ts`
  - Do not change any `it`, `expect`, helper function or data in that file. Confirm with `git diff lib/contrast.test.ts` that only comment lines changed
  - _Requirements: 8.2_

- [x] 7. Checkpoint: full suite and checks
  - Run `npx vitest --run`, `npm run typecheck` and `npm run lint`. All three must pass, and the 39 baseline test files and 249 baseline tests must still pass. List any pre-existing test that failed and why before changing it. Expected result: none needs an assertion change (see the "Existing tests" table in `design.md`). Ask the user if questions arise.
  - _Requirements: 8.1, 8.3, 8.4, 8.5_

- [x] 8. Manual verification in a browser (not a unit test)
  - Result (reported by the user): one vignette; opacity 0.04 at veil 100, 0.058 at 90, 0.184 at 20; scale 1, 0.94, 0.52; flicker period 3.36 s at veil 20; the input, Ask and Skip paint above the vignette; no horizontal overflow; all labels including GOODBYE readable at veil 20. These match the mapping (intensity 0.8 gives 0.184, 0.52 and 3.36 s).
  - Run `npm run dev` and open `/seance` with a session. Use the browser dev tools, a real pointer and the keyboard. Check each item and note the result:
  - **Controls paint above the Vignette**
    - The question input, the Ask button and the Skip button are not darkened at any veil value. Compare their colors at veil 100 and at veil 10. In the elements panel, confirm the form and the Skip button have `z-index: 30` and the Vignette wrapper has `z-index: 20`
    - Skip appears while a reply plays. Check it is bright and clickable at veil 10, and that Escape still skips
    - The Vignette never blocks a click: click and focus the input, the Ask button, Skip, the log region and "Begin a new séance" at veil 10
    - Tab through the page and check that focus rings are visible and not dimmed on the three controls
    - If a wrapper traps the Skip button under the Vignette (a stacking context), apply the fallback in `design.md`: move the Vignette to `z-10` and give the board column `z-20`
  - **The page is visibly different between veil 100 and veil 10**
    - Vignette: at veil 100 the edges are nearly clear. At veil 10 the clear center is clearly smaller and the edges and corners over the cards, the board and the log are darker and grayer
    - Glow: at veil 100 the board glow is a slow, shallow candle. At veil 10 it gutters deeper, runs about twice as fast and leans reddish
    - There must be only one vignette: no second dark ring inside the board and no extra edge gradient behind the page
    - The page has no new scrollbar, no layout shift when the veil changes, and still fits one screen where it fits today
  - **Safety and accessibility**
    - Watch the glow for 30 seconds at veil 0. It should ramp smoothly, never blink on and off, and never go dark enough to hide the board letters
    - Turn on reduced motion (OS setting or the dev tools rendering panel). The glow holds still, the vignette holds still and still reflects the veil, and no transition runs when the veil changes
    - Read the reply text, the veil meter and the Spirit_Log at veil 0 and confirm all text is easy to read
  - Take screenshots at veil 100 and at veil 10 and keep them for task 9
  - _Requirements: 2.4, 2.5, 3.5, 3.7, 4.1, 4.2, 5.6, 5.7, 6.1, 6.2, 7.1, 7.2, 7.3_

- [-] 9. Tune the constants (skipped by the user: the constants stay as they are unless asked)
  - Compare the screenshots from task 8 at veil 100 and veil 10, side by side. If the difference is not obvious, adjust only the named constants in `lib/atmosphere/mapping.ts` (`VIGNETTE_OPACITY_MIN`, `VIGNETTE_SCALE_MIN`, `VIGNETTE_CLEAR_STOP_PCT`, `GLOW_CENTER_*`, `GLOW_AMPLITUDE_*`, `GLOW_TINT_MAX_PCT`, `FLICKER_PERIOD_*`). Do not edit the logic, the CSS rules or the component code
  - Levers in order of preference: a larger `GLOW_TINT_MAX_PCT`, a smaller `VIGNETTE_SCALE_MIN`, a smaller `VIGNETTE_CLEAR_STOP_PCT`, a larger `GLOW_AMPLITUDE_MAX`
  - Keep the guards intact. After each change re-run `npx vitest --run lib/atmosphere`. The tests fail if `VIGNETTE_ALPHA_CAP` breaks text contrast, if the glow peak breaks the board contrast checks, if `FLICKER_PERIOD_MIN_S` falls below the rate-cap limit, or if a Requirement 7 threshold stops holding. Do not raise `VIGNETTE_ALPHA_CAP` above the largest value that passes the contrast test. If the tests block a change you want, stop and ask the user instead of loosening a test
  - Re-take the screenshots and finish when the veil 10 page is obviously more haunted than the veil 100 page
  - _Requirements: 2.6, 3.5, 3.6, 7.1, 7.2, 7.3, 7.4_

- [x] 10. Final checkpoint
  - Run `npx vitest --run`, `npm run typecheck` and `npm run lint` once more after tuning, and confirm `git diff --stat` shows no change under `lib/sound` and no change under `lib/board`. Ask the user if questions arise.
  - _Requirements: 5.8, 6.4, 8.1, 8.5_
