# Requirements Document

> **Amended by `spirit-voices` (Group 3).** Three things changed, and the text below is kept for the record with each item marked superseded: (1) the Vignette no longer tightens by scaling its box. A box scaled below 0.5 became smaller than the screen and drew a hard-edged rectangle (the "lighter band"), so the box now always fills the viewport and the tighter look comes from the gradient radius, `--haunt-vignette-scale`, which is a registered number so it still eases; (2) the Vignette shade is a very dark red (`oklch(0.06 0.04 25)`), not a near-neutral, so the red deepens as the veil thins, and it stays darker than the page background; (3) the glow tints toward the new `--ember` token, up to 85% (`GLOW_TINT_MAX_PCT`), instead of `--destructive` at 40%. The theme tokens are much darker, so the contrast expectations were re-checked with the same 4.5:1 threshold and none was lowered. The alpha cap (0.22), the single vignette, the single flicker, reduced motion and the z-order of the controls are unchanged.

## Introduction

Haunting atmosphere makes the Seance_Screen look scarier as the veil thins. It is a visual-only feature. Every effect is a function of the existing Veil_Thickness, so the page looks calm at 100 and clearly haunted near 0. It adds no audio, no routes and no dependencies, and it changes nothing in `lib/sound` or in `lib/board` (`veilAtmosphere` in `lib/board/atmosphere.ts` stays untouched and keeps driving the fog).

The feature replaces the current veil-driven vignette and flicker. It does not add a second pair on top of them. It adds a pure Intensity_Mapping and drives exactly one Vignette and exactly one Candle_Flicker from it. What exists today, and what this feature does with it:

- `SeanceAtmosphere` (`components/seance/seance-atmosphere.tsx`) renders the fog and one `.vignette-layer` behind all content. It is edited to render the single new Vignette.
- `OuijaBoard` (`components/seance/ouija-board.tsx`) renders a second `.vignette-layer` inside the board, a `.board-flicker` wrapper that dims the board face, and a `.board-candle` glow. The second `.vignette-layer` and the `.board-flicker` wrapper are removed. `.board-candle` becomes the single Candle_Flicker target.
- `app/globals.css` holds the `.vignette-layer`, `.board-candle` and `.board-flicker` rules. They are edited or removed so that the new mapping drives them.
- `lib/contrast.test.ts` and `lib/board/atmosphere.test.ts` hold the existing contrast and atmosphere tests. They keep passing (Requirement 8).
- `useSeanceStream()` exposes `veilThickness` to Seance_Screen components.
- The project rules apply: dark theme only, theme tokens from `app/globals.css` and no hard-coded colors, motion limited to `transform` and `opacity`, React Compiler on, Cache Components enabled, and every motion respects `prefers-reduced-motion`.

Assumption: "brightness" of the Board_Glow is produced by animating `opacity` of the glow layer, not by animating a `filter`, because the motion rules allow only `transform` and `opacity`.

Assumption: a non-finite Veil_Thickness of NaN maps to an Intensity of 0 (calm). This differs from `clampVeil`, which maps NaN to 0 veil. A calm fallback is safer for a visual effect fed with bad data. Infinite values clamp to the nearest bound.

Assumption: the Vignette paints above the cards and the board, so it is visible on the page, and below the Interactive_Controls. It has `pointer-events: none`. Because it sits above text, its strength is capped by a contrast limit (Requirement 2).

Assumption: at Intensity 0 the Board_Glow keeps a gentle calm candle motion close to today's look, so the veil-100 page does not change character. The amplitude therefore does not drop to 0 at Intensity 0 (Requirement 3).

## Glossary

- **Seance_Screen**: The `/seance` page, containing the Board, the Veil_Meter, the question input, the Ask button, the Skip button and the Spirit_Log.
- **Board**: The ouija-style surface on which the reply is revealed.
- **Board_Glow**: The `.board-candle` inner glow layer of the Board.
- **Veil_Thickness**: A number from 0 to 100 in normal use. 100 is a fully thick veil and 0 is a fully thin veil.
- **Intensity**: A number from 0 to 1 derived from Veil_Thickness. 0 means a thick veil and 1 means Veil_Thickness 0.
- **Intensity_Mapping**: The pure function `veilToIntensity` exported from `lib/atmosphere/mapping.ts`.
- **Atmosphere_Properties**: The CSS custom properties set from Veil_Thickness through the Intensity_Mapping: `--haunt-intensity`, `--haunt-vignette-opacity`, `--haunt-vignette-scale`, `--haunt-glow-center`, `--haunt-glow-amplitude`, `--haunt-glow-tint`, `--haunt-vignette-clear` and `--haunt-flicker-period`.
- **Vignette**: The single dark overlay along the screen edges whose strength and tightness follow Intensity. It is the one element with `data-haunt-vignette` and class `vignette-layer`.
- **Vignette_Alpha_Cap**: The highest alpha the Vignette may reach at any pixel, a constant defined in one place and chosen so that all text stays AA.
- **Candle_Flicker**: The single irregular CSS keyframe animation of the Board_Glow opacity.
- **Flicker_Step**: One ramp of the Board_Glow opacity between two consecutive keyframes with different values. A Flicker_Step counts in every one-second window that it overlaps, even partly, so the limit holds under the strictest reading.
- **Flicker_Rate_Cap**: The maximum number of Flicker_Steps in any one-second window, a constant of 3.
- **Flicker_Opacity_Floor**: The lowest Board_Glow opacity the Candle_Flicker may reach, a constant defined in one place.
- **Flicker_Opacity_Peak**: The highest Board_Glow opacity the Candle_Flicker may reach, a constant defined in one place and chosen so that Board text keeps its contrast.
- **Reduced_Motion_Preference**: The user's `prefers-reduced-motion: reduce` setting.
- **Interactive_Controls**: The question input, the Ask button and the Skip button.
- **Test_Suite**: The Vitest tests, including fast-check property-based tests, run with the `test` npm script.

## Requirements

### Requirement 1: Intensity mapping

**User Story:** As a developer, I want one pure function that turns the veil into an intensity, so that every visual effect follows the same tested curve.

#### Acceptance Criteria

1. THE Intensity_Mapping SHALL live in `lib/atmosphere/mapping.ts`, SHALL be a pure function with no imports from React, the DOM or `lib/board`, and SHALL return a number from 0 to 1 inclusive for every numeric input.
2. THE Intensity_Mapping SHALL return 0 for a Veil_Thickness of 100 and 1 for a Veil_Thickness of 0.
3. THE Intensity_Mapping SHALL return a value that does not decrease as Veil_Thickness decreases.
4. WHEN Veil_Thickness is above 100, THE Intensity_Mapping SHALL return the value for 100, and WHEN Veil_Thickness is below 0, THE Intensity_Mapping SHALL return the value for 0.
5. WHEN Veil_Thickness is `Infinity` or `-Infinity`, THE Intensity_Mapping SHALL return the value for 100 or for 0 respectively.
6. WHEN Veil_Thickness is NaN, THE Intensity_Mapping SHALL return 0.
7. THE Intensity_Mapping SHALL return the same output for the same input on every call.
8. THE `lib/atmosphere` module SHALL also export pure functions that convert Intensity into the vignette opacity, the vignette scale, the glow center, the glow amplitude and the flicker period. Each SHALL be bounded by constants defined in that module, and each SHALL be monotonic in Intensity (opacity, center and amplitude do not decrease, scale and period do not increase).

### Requirement 2: Vignette

**User Story:** As a visitor, I want the edges of the screen to darken and tighten as the veil thins, so that the room feels like it is closing in without making the controls or text harder to use.

#### Acceptance Criteria

1. THE Seance_Screen SHALL render the Vignette as a dark gradient along the screen edges, drawn from a theme token with no hard-coded color value.
*(2.2 superseded by `spirit-voices`: the box is never scaled. The clear area shrinks through the gradient radius, driven by `--haunt-vignette-scale`, and the edge darkness still grows through `opacity`.)* 2. THE Vignette SHALL tighten as Intensity rises: its clear center area SHALL shrink through a `transform: scale()` driven by `--haunt-vignette-scale`, and its edge darkness SHALL grow through `opacity` driven by `--haunt-vignette-opacity`.
*(2.3 superseded by `spirit-voices`: the shade is a very dark red, darker than the page.)* 3. THE Vignette shade color SHALL be a near-neutral dark theme token, so that the edges lose color (desaturate) toward neutral dark as the veil thins.
4. THE Vignette overlay SHALL set `aria-hidden="true"` and `pointer-events: none`, so that it neither appears to assistive technology nor blocks a click, tap or focus.
5. THE Vignette overlay SHALL paint above the board, the cards and the Spirit_Log, and below the Interactive_Controls in the stacking order, so that it never covers the question input, the Ask button or the Skip button.
6. THE Vignette alpha at every pixel and every Intensity SHALL be at most the Vignette_Alpha_Cap, and the Vignette_Alpha_Cap SHALL be low enough that `foreground` and `muted-foreground` text on `card` and on `background` keep a contrast of at least 4.5:1 when blended with the Vignette shade at that alpha.
7. WHEN Veil_Thickness changes, THE Vignette SHALL change through a CSS `transition` on `opacity` and `transform` only.
8. THE Vignette overlay SHALL use `position: fixed`, SHALL take no space in the document flow and SHALL add no layout shift.

### Requirement 3: Candle flicker

**User Story:** As a visitor, I want the board's glow to gutter like a candle that is losing its air, so that the thinning veil feels alive and unsafe.

#### Acceptance Criteria

1. THE Seance_Screen SHALL have exactly one Candle_Flicker, applied to the Board_Glow, and the Candle_Flicker SHALL animate only the `opacity` of the Board_Glow.
2. THE Candle_Flicker SHALL use keyframes with irregular timing and irregular depth, not a fixed on/off cycle.
3. THE Candle_Flicker amplitude SHALL not decrease as Intensity increases, and the animation period SHALL not increase as Intensity increases, so that the flicker is deeper and faster when the veil is thin.
4. WHILE Intensity is 0, THE Candle_Flicker SHALL be a gentle calm candle whose amplitude is at most the calm amplitude defined in `lib/atmosphere/mapping.ts`.
5. THE Candle_Flicker SHALL contain no more than the Flicker_Rate_Cap of 3 Flicker_Steps in any one-second window, at every Intensity from 0 to 1, including the wrap from the last keyframe to the first.
6. THE Candle_Flicker SHALL keep the Board_Glow opacity at or above the Flicker_Opacity_Floor and at or below the Flicker_Opacity_Peak at every Intensity, and the Flicker_Opacity_Peak SHALL be chosen so that the Board letters (`foreground`) keep a contrast of at least 4.5:1 under the glow at full strength, and the Board labels (`muted-foreground`) keep at least 4.5:1 at the position of the slot nearest to a board edge, using the glow falloff model of the design.
7. THE Candle_Flicker SHALL leave the reply text and the live region content unchanged in opacity, so that only the Board_Glow flickers.
*(3.8 superseded by `spirit-voices`: the tint is toward `--ember`, up to 85%.)* 8. THE glow color SHALL shift from the `glow` token toward the `destructive` token as Intensity rises, through a static color value set from `--haunt-intensity` and not animated.
9. THE Test_Suite SHALL include a test that reads the keyframes and the period formula from the shipped CSS and the mapping module and verifies Criteria 3.5 and 3.6 for generated Intensity values.

### Requirement 4: Reduced motion

**User Story:** As a visitor who has asked for less motion, I want the haunting to hold still, so that nothing flickers or moves on my screen.

#### Acceptance Criteria

1. WHILE the Reduced_Motion_Preference is on, THE Candle_Flicker SHALL be off and the Board_Glow SHALL hold a static opacity that still follows Intensity through `--haunt-glow-center`.
2. WHILE the Reduced_Motion_Preference is on, THE Seance_Screen SHALL show only a static Vignette whose strength and tightness still follow Intensity.
3. WHILE the Reduced_Motion_Preference is on, THE Vignette SHALL change with no `transition`, and every `animation` and `transition` rule that this feature adds or edits SHALL compute to `none`.
4. THE reduced-motion rules SHALL be written in CSS with a `@media (prefers-reduced-motion: reduce)` block, so that they apply before hydration and without JavaScript.
5. THE Test_Suite SHALL include a test that every animation and transition this feature adds or edits is switched off inside the `prefers-reduced-motion: reduce` block.

### Requirement 5: Performance and architecture

**User Story:** As a developer, I want the effect to cost almost nothing at runtime, so that the page stays smooth and the code follows the project's React and Next.js rules.

#### Acceptance Criteria

1. THE Seance_Screen SHALL set the Atmosphere_Properties from Veil_Thickness during render, as inline `style` custom properties on one element, and SHALL drive every animation from CSS keyframes and transitions only.
2. THE feature SHALL hold no React state that changes per animation frame, SHALL start no `requestAnimationFrame` loop, `setInterval` or `setTimeout` for the effect, and SHALL re-render only when Veil_Thickness changes.
3. THE feature SHALL follow the React Compiler rules: it SHALL use no `useMemo`, `useCallback` or `React.memo`, SHALL read no ref during render and SHALL mutate no value during render.
4. THE Atmosphere component SHALL be a Client Component only as far as it needs `useSeanceStream()`, and the Intensity_Mapping SHALL be importable from a Server Component.
5. THE feature SHALL work with Cache Components: it SHALL read no cookies, time or randomness during render, SHALL keep its markup identical between the server render and the first client render for the same Veil_Thickness, and SHALL sit inside the existing Suspense and state boundaries of the Seance_Screen.
6. THE feature SHALL add no layout shift: the Vignette is fixed-position, the Candle_Flicker animates only `opacity`, and no element changes size, margin or position.
7. THE Seance_Screen SHALL keep fitting on one screen at the viewport sizes where it fits today, with no new scrollbar and no change to the heights of the Board, the Veil_Meter, the form or the Spirit_Log.
8. THE feature SHALL add no new route, no new dependency and no audio.
9. THE feature SHALL use theme tokens from `app/globals.css` only, SHALL work in the dark theme, and SHALL hard-code no hex or color-function values outside the token definitions in `app/globals.css`.

### Requirement 6: One vignette, one flicker, and the files that change

**User Story:** As a developer, I want a single vignette and a single flicker on the page, so that the effects do not stack and the old and new code cannot disagree.

#### Acceptance Criteria

1. THE Seance_Screen DOM SHALL contain exactly one element with `data-haunt-vignette` and exactly one element with class `vignette-layer`, and these SHALL be the same element.
2. THE Seance_Screen DOM SHALL contain no other element that applies a veil-driven or static edge-darkening radial gradient, so the static radial gradient in `VeilAtmosphere` SHALL be switched off on the Seance_Screen and SHALL stay unchanged on the other pages.
3. THE second `.vignette-layer` inside `OuijaBoard`, the `.board-flicker` wrapper in `OuijaBoard`, the `@keyframes board-flicker` rule, the `.board-flicker` rule and the `--flicker` and `--vignette-scale` custom properties set by `OuijaBoard` SHALL be removed.
4. THE feature SHALL leave `veilAtmosphere` and every other export of `lib/board/atmosphere.ts` unchanged, SHALL leave the fog and the `--glitch` effect unchanged, and SHALL change no file under `lib/sound` and no other file under `lib/board`.
5. THE feature SHALL change only these existing files: `components/seance/seance-atmosphere.tsx`, `components/seance/ouija-board.tsx`, `app/globals.css`, `components/seance/question-form.tsx` and the Skip button in `ouija-board.tsx` (stacking order only), `components/veil-screen/veil-atmosphere.tsx` and `app/seance/page.tsx` (the switch of Criterion 6.2), and the comments of `lib/contrast.test.ts`. It SHALL add `lib/atmosphere/mapping.ts` and its tests.
6. THE Test_Suite SHALL include a render test that counts the elements of Criterion 6.1 in the Seance_Screen markup, and a source test that no file other than the Atmosphere component renders `vignette-layer`.

### Requirement 7: Visible difference

**User Story:** As a judge or a visitor looking at a screenshot, I want the page at veil 10 to look clearly more haunted than at veil 100, so that the effect is not a subtle tweak.

#### Acceptance Criteria

1. THE vignette opacity at Veil_Thickness 10 SHALL exceed the vignette opacity at Veil_Thickness 100 by at least 0.15.
2. THE vignette scale at Veil_Thickness 10 SHALL be at most 0.6 times the vignette scale at Veil_Thickness 100.
3. THE glow amplitude at Veil_Thickness 10 SHALL be at least 2.5 times the glow amplitude at Veil_Thickness 100, and the flicker period at Veil_Thickness 10 SHALL be at most 0.6 times the flicker period at Veil_Thickness 100.
4. THE Test_Suite SHALL assert Criteria 7.1 to 7.3 on the mapping functions.

Note on Criterion 7.3: the period ratio was first 0.5 and was changed to 0.6. The five-ramp keyframes keep at most 3 ramps overlapping a one-second window only while the period is at least about 2.63 s (any two consecutive gaps sum to at least 38 percent, and 1 s / 0.38 is 2.63 s). The minimum period is set to 2.7 s for a small margin. With a linear period from 6 s to 2.7 s, the period at Veil_Thickness 10 is 3.03 s, a ratio of 0.505. A ratio of 0.5 would need a minimum period of about 2.67 s, which leaves almost no margin above the 2.63 s limit, or a non-linear curve. Both were rejected, so the ratio is 0.6.

### Requirement 8: Existing tests keep passing

**User Story:** As a developer, I want the current tests to guard the change, so that the feature cannot quietly weaken contrast or break the board.

#### Acceptance Criteria

1. THE Test_Suite SHALL pass in full after the change, and the 39 test files and 249 tests that pass today SHALL still pass, except for the tests that `tasks.md` lists as updated with a reason.
*(8.2 amended by `spirit-voices`: `lib/contrast.test.ts` gained rows for the Board_Word, the glow text, error text and the non-text 3:1 checks for `--ember` and the focus ring, and two rows that named the removed label were renamed. No threshold was lowered, and the 4.5:1 AA bar is unchanged. The vignette and glow tests read `ember` where they read `destructive`.)* 2. THE assertions of `lib/contrast.test.ts` SHALL stay unchanged, and the feature SHALL add new contrast tests for the Vignette and the Board_Glow instead of loosening any existing one.
3. THE tests under `lib/board`, including `lib/board/atmosphere.test.ts`, SHALL pass unchanged.
4. THE tests under `components/seance` (including `board-sound.test.tsx` and the board, exchange-card, poetic-reveal and seance-client property tests) SHALL pass, and any of them that must change SHALL be listed in `tasks.md` with the reason for the change.
5. THE Test_Suite SHALL be run together with `npm run typecheck` and `npm run lint`, and all three SHALL pass.

### Requirement 9: Testable properties

**User Story:** As a developer, I want the key guarantees stated as properties, so that fast-check can hold the feature to them as the code changes.

#### Acceptance Criteria

1. THE Test_Suite SHALL include a fast-check property test, of at least 100 generated cases, that for any finite or non-finite number the Intensity_Mapping returns a value from 0 to 1 inclusive, and that for any two Veil_Thickness values `a <= b` the Intensity for `a` is greater than or equal to the Intensity for `b`.
2. THE Test_Suite SHALL include a unit test that the Intensity_Mapping returns 0 for 100, 1 for 0, 0 for NaN, and the clamped values for inputs below 0 and above 100.
3. THE Test_Suite SHALL include a property test that, for generated Intensity values, every derived value (Requirement 1.8) stays within its declared bounds and is monotonic.
4. THE Test_Suite SHALL include a test that, with the Reduced_Motion_Preference on, the shipped CSS gives the Candle_Flicker and the Vignette no animation and no transition.
5. THE Test_Suite SHALL include a render test that the Vignette overlay has `aria-hidden="true"` and `pointer-events: none` at every generated Veil_Thickness.
6. THE Test_Suite SHALL include the Flicker_Rate_Cap, Flicker_Opacity_Floor and Flicker_Opacity_Peak checks of Requirement 3.9, the Vignette_Alpha_Cap contrast check of Requirement 2.6, and the single-instance tests of Requirement 6.6.
7. THE Test_Suite SHALL run without network access and without any environment variable.
