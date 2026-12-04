# Implementation Plan: Séance Sound Design

> **Superseded by `spirit-voices` (Requirement 9 and `design.md` section 2, Route A):** the poetic reply is no longer rendered, so `PoeticReveal` is gone and the word tick no longer plays. `playWordTick` and the `word` event stay in the engine and keep their tests, dormant. The dead-air duck is unaffected (it is keyed to hesitation voices from the board sequence).

> **Superseded by `spirit-voices` Group 5 (dread sound), for the closing swell and the drone:** the closing swell is gone. The engine has no `playSwell`; `playGoodbye` plays a tape stop on the drone (pitch falls to a quarter and fades over 2.5 s) and then one low toll, starting at the drift-off, and `closingFade` now only covers the silent close of a reloaded closed session. The ambient drone is no longer two sine oscillators at 55 and 55.7 Hz: it is two detuned triangle oscillators around 55 Hz plus a minor second that fades in with dread. Reason: the play-test found the sound not scary enough, and a rising swell fights a falling pitch. New layers (whispers, a riser with an impact, a wood creak) are specified in `spirit-voices` Requirements 25 to 35. Requirement and design text below that describes the swell or the old drone is kept as history. The heartbeat, veil creaks, event sounds, caps and limiter are unchanged.

## Overview

Implementation is bottom-up and in TypeScript, with no new dependencies. First the pure `lib/sound/mapping.ts` module, then the Web Audio `lib/sound/engine.ts`, then the client-side `SoundProvider`, `useSoundEngineEvents` hook and `SoundToggle`, and finally the wiring into `app/layout.tsx`, both page headers, the spirit picker, `OuijaBoard`, `Board` and, for the optional word tick, `PoeticReveal`. Each step ends with its code connected to what came before.

The board now plays through `createBoardSequenceDriver` (actuator calls `moveTo(position, durationMs)`, `glow(key, durationMs)`, `driftOff()` and `hesitate(durationMs)`), then `PoeticReveal` reveals the reply word by word, and a `TurnScope` can skip or cancel it all. No task changes `lib/board/*`. Task 1 is done and unaffected: `lib/sound/mapping.ts` needs no change.

The fast-check property tests for the seven correctness properties in the design are required tasks. All other tests (unit, component, integration) are optional and marked with `*`.

Two approved constraints apply to every task below and must be preserved in review:

1. **No render-time browser access; layout stays a Server Component.** `SoundProvider` must not read `localStorage` or touch `window` or `AudioContext` during render or in `useState` initializers. It reads the stored preference and detects `AudioContext` support in a post-mount effect. `app/layout.tsx` stays a Server Component and only adds `<SoundProvider>{children}</SoundProvider>`.
2. **Ref-and-effect event forwarding.** `useSoundEngineEvents` forwards board events to the engine through refs and effects, never through component state, so a board event (a glide, a glow or a revealed word) causes zero extra re-renders. No manual `useMemo`, `useCallback` or `React.memo` anywhere (React Compiler is on).

Colors come from theme tokens only, and the Next.js docs in `node_modules/next/dist/docs/` should be consulted before writing Next.js-specific code (see `AGENTS.md`).

## Tasks

- [x] 1. Implement the pure Sound_Mapping module
  - [x] 1.1 Create `lib/sound/mapping.ts`
    - Export constants `MASTER_GAIN_CAP` (0.3), `FADE_TIME_MS` (400), `HEARTBEAT_ONSET` (20), `HEARTBEAT_BPM_AT_ONSET` (60), `HEARTBEAT_BPM_MAX` (110), `DRONE_GAIN_MIN/MAX`, `WIND_FREQ_MIN_HZ` (100), `WIND_FREQ_MAX_HZ` (8000), `VEIL_CROSSING_THRESHOLDS` ([50, 20])
    - Implement `soundMapping(veilThickness)`: treat `NaN` as 100, clamp with `clampVeil` from `lib/board/atmosphere.ts`, then three linear interpolations (drone gain, wind filter frequency, heartbeat BPM, 0 above the onset)
    - Implement `veilCrossings(previous, next)`, returning the thresholds crossed in order, and an empty array for a rise or no crossing
    - No imports from React, the DOM or Web Audio
    - _Requirements: 4.3, 4.4, 4.5, 6.4, 6.6, 6.7, 13.1, 13.2, 13.3, 13.4, 13.8, 13.9_

  - [x] 1.2 Write property test for Sound_Mapping totality
    - Create `lib/sound/mapping.property.test.ts`; use `fc.double()` including `NaN` and infinities, `numRuns >= 100`
    - **Property 1: Sound_Mapping totality**
    - **Validates: Requirements 4.5, 6.7, 13.2, 13.4**

  - [x] 1.3 Write property test for Sound_Mapping bounds
    - Add to `lib/sound/mapping.property.test.ts`
    - **Property 2: Sound_Mapping bounds**
    - **Validates: Requirements 4.5, 6.7, 13.4**

  - [x] 1.4 Write property test for Drone_Gain monotonicity
    - Add to `lib/sound/mapping.property.test.ts`; pairs of non-NaN doubles with `a <= b`
    - **Property 3: Drone_Gain monotonicity**
    - **Validates: Requirements 4.3, 13.5**

  - [x] 1.5 Write property test for Wind_Filter_Frequency monotonicity
    - Add to `lib/sound/mapping.property.test.ts`
    - **Property 4: Wind_Filter_Frequency monotonicity**
    - **Validates: Requirements 4.4, 13.6**

  - [x] 1.6 Write property test for Heartbeat_Rate monotonicity and anchors
    - Add to `lib/sound/mapping.property.test.ts`; include the linear formula for `0 <= v <= 20`
    - **Property 5: Heartbeat_Rate monotonicity and anchors**
    - **Validates: Requirements 6.6, 6.7, 13.7, 13.9**

  - [x] 1.7 Write property test for agreement with clampVeil
    - Add to `lib/sound/mapping.property.test.ts`; non-NaN inputs, `soundMapping(v)` deep-equals `soundMapping(clampVeil(v))`
    - **Property 6: Sound_Mapping agrees with clampVeil**
    - **Validates: Requirements 13.8**

  - [ ]* 1.8 Write unit tests for the mapping
    - Create `lib/sound/mapping.test.ts`: anchors at 100, 20 and 0, `NaN` equals the value for 100, and `veilCrossings` examples (rise, cross 50, cross 20, both in one jump, already below both)
    - _Requirements: 6.1, 6.2, 6.4, 13.3, 13.9_

- [x] 2. Implement the Audio_Engine
  - [x] 2.1 Create `lib/sound/engine.ts` core: master gain, ambient layer, fades, teardown
    - Export `AmbientSoundHandle` and `createSoundEngine(context: AudioContext)`; the engine never creates the context and never touches `window`, `document` or React
    - Build `Master_Gain` (ramps from 0 to `MASTER_GAIN_CAP` over `FADE_TIME_MS`, never above the cap) routed to `context.destination`
    - Build the single shared noise buffer, the two-oscillator detuned drone and the looping lowpass-filtered wind, all with attack and release of at least 5 ms
    - Implement `setVeil` (parameter ramp of at least 100 ms from `soundMapping`), `fadeIn`, `fadeOut({ suspend })`, `resume` and `dispose` (ramp master to 0, stop sources, disconnect nodes, clear timers, close the context)
    - Wrap node creation in try/catch so a failure surfaces to the caller as a thrown error the provider can handle
    - _Requirements: 4.1, 4.2, 4.6, 4.7, 7.4, 8.1, 8.2, 8.3, 8.7, 8.8, 9.3, 11.3_

  - [x] 2.2 Add One_Shot_Voices and voice admission to `lib/sound/engine.ts`
    - Export `EVENT_SOUND_CAP` (8), `VOICE_CAP` (12), `SKIP_FADE_MS` (150), `CANCEL_RELEASE_MS` (30) and `WORD_TICK_MIN_GAP_MS` (80); import `HESITATION_MAX_MS`, `GLIDE_MS`, `DWELL_MS` and `BOARD_FADE_MS` from `lib/board/timing.ts`
    - Event_Sounds: `playHesitation(durationMs)` (soft low creak, length `durationMs` up to `HESITATION_MAX_MS`), `playSlide(durationMs)` (soft noise slide from the shared buffer, length `durationMs` up to `GLIDE_MS`), `playChime(durationMs)` (quiet chime, 20 ms to `DWELL_MS`, default `DWELL_MS`), `playWordTick()` (60 ms or less, dropped when closer than `WORD_TICK_MIN_GAP_MS` to the previous one). Hesitation and slide play nothing for a duration of 0 or less
    - Peak gains ordered: word tick below chime, chime below slide and hesitation creak
    - Other voices: `playCreak` (veil creak), heartbeat beats via `setHeartbeatActive` (rate read from the last `setVeil`, stops above `HEARTBEAT_ONSET`) and `playSwell` (rises over 2 to 4 s, idempotent per session)
    - Implement `admitVoice(kind)` with the caps and the drop and eviction order in 9.4 to 9.6 (Event_Sounds are the droppable and evictable kind; the swell is never dropped)
    - Enforce at least 500 ms between veil creak start times, queueing a second creak requested during that window
    - Schedule each voice's stop no later than the end of its release, and on `ended`, forced eviction or release run a single cleanup that stops sources, disconnects nodes, clears timers and removes the voice from the registry
    - `closingFade()`: fade swell, heartbeat and ambient to silence over `BOARD_FADE_MS` and stop the heartbeat
    - `releaseEventSounds("skip" | "cancel")`: ramp every live Event_Sound to 0 over `SKIP_FADE_MS` or `CANCEL_RELEASE_MS` (release at least 5 ms), then clean up; leave ambient, heartbeat, veil creaks and swell alone; idempotent
    - Make `setPreference` off, closing fade completion and `dispose` stop and disconnect every live voice and clear every voice timer
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 5.8, 6.1, 6.2, 6.3, 6.5, 6.8, 6.9, 7.1, 7.2, 7.3, 9.1, 9.2, 9.4, 9.5, 9.6, 9.7, 14.1, 14.4, 14.5, 14.6, 14.7_

  - [x] 2.3 Write property test for voice lifecycle and resource caps
    - Create `lib/sound/engine.property.test.ts` with a minimal fake `AudioContext`, `AudioNode`, `AudioParam` and `AudioBufferSourceNode` that record `connect`, `disconnect`, `start`, `stop` and `createBuffer` calls, plus a virtual clock and `vi.useFakeTimers()`
    - Generate arrays of at least 200 events (hesitation, slide, chime, wordTick, creak, heartbeat, skip, cancel, swell, with at least one swell), at least 100 runs; assert live node count equals the Ambient_Baseline after all voices end, the Voice_Cap and Event_Sound_Cap were never exceeded, the swell was never dropped, no Event_Sound started before a skip or cancel is still live after that release's fade, and exactly one noise buffer was created
    - **Property 7: Voice lifecycle and resource caps**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, 14.1, 14.4, 14.5**

  - [x]* 2.4 Write unit tests for the engine
    - Create `lib/sound/engine.test.ts` using the same fake context: peak gain order (word tick, chime, slide and hesitation creak), hesitation, slide and chime lengths follow `durationMs` with the clamps in 5.1 to 5.4, a duration of 0 plays no slide or hesitation, a word tick inside `WORD_TICK_MIN_GAP_MS` is dropped, master gain never above `MASTER_GAIN_CAP`, `fadeIn` and `fadeOut` ramp over `FADE_TIME_MS`, `closingFade` ramps over `BOARD_FADE_MS`, `releaseEventSounds` fades over `SKIP_FADE_MS` or `CANCEL_RELEASE_MS` and leaves ambient, heartbeat, veil creaks and swell running, `dispose` stops sources and closes the context, two creaks start at least 500 ms apart
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 6.3, 7.2, 8.1, 8.2, 8.3, 8.8, 14.1, 14.4, 14.6_

- [x] 3. Checkpoint - Mapping and engine
  - Run `npm run test`, `npm run typecheck` and `npm run lint`. Ensure all pass, ask the user if questions arise.

- [x] 4. Implement the client sound layer
  - [x] 4.1 Create `components/sound/sound-provider.tsx`
    - Export `SoundPreference`, `SoundContextValue`, `SoundContext`, `SoundProvider` and `useSound`; context holds `preference`, `audioActive`, `audioAvailable`, `setPreference`, `notifyGesture` and `engineRef` (a ref, not state)
    - Constraint 1: initial state is the literals `"off"`, `false`, `true`; no read of `localStorage`, `window` or `AudioContext` during render or in any `useState` initializer. One post-mount effect restores the preference from `localStorage` under key `seance:sound` (try/catch, unrecognized value becomes `"off"`) and detects `AudioContext` to set `audioAvailable`
    - Gesture_Listeners effect, active only while `preference === "on" && !audioActive`: one-shot `document` `pointerdown` and `keydown`, ignoring targets inside `[data-sound-toggle]` and pure modifier keys, removed on first handled gesture, on preference off and on unmount
    - `startAudio`: synchronously inside the gesture handler, before any `await`, construct `new AudioContext()` (no `webkitAudioContext`) and call `resume()`; then `await import("@/lib/sound/engine")` and `createSoundEngine`; on resume rejection, import failure or construction failure reset `audioActive` to false, re-attach listeners and show no error
    - Persist the preference in try/catch; make every method a no-op when `audioAvailable` is false
    - `visibilitychange` and `AudioContext` `onstatechange` handling (fade out and suspend when hidden, resume and fade in when visible, unrequested suspend or interrupt sets `audioActive` false, unrequested return to running sets it true and fades in)
    - `usePathname()` effect: fade out and back in around route changes, ramp the ambient layer to `setVeil(100)` once `/` is displayed
    - Unmount cleanup calls `engine.dispose()`; no `useMemo`, `useCallback` or `React.memo`
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 4.7, 7.4, 8.4, 8.5, 8.6, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 11.1, 11.2, 11.3, 11.4, 12.1_

  - [x] 4.2 Create `components/sound/use-sound-engine-events.ts`
    - Export `BoardSoundEvent` (`hesitate`, `glide` and `glow` with a duration, `word`, `drift-off`) and `useSoundEngineEvents({ veilThickness, closing, turn })` returning `{ reportBoardEvent }`
    - Constraint 2: `reportBoardEvent` reads `engineRef.current` and the turn from refs at call time, calls `playHesitation`, `playSlide`, `playChime`, `playWordTick` or `closingFade` directly inside a try/catch that never lets an error out; no `setState`, nothing derived from engine state, a no-op when `engineRef.current` is `null`
    - Gating: drop `hesitate`, `glide`, `glow` and `word` when `turn` is null, `turn.skipped` or `turn.cancelled` is true, or the closing fade has begun for this turn; never drop `drift-off` for being skipped; `drift-off` calls `closingFade()` and marks the closing fade as begun until `turn` changes
    - One effect keyed on `turn`: `turn.onSkip` calls `releaseEventSounds("skip")`, the `turn.signal` `abort` event calls `releaseEventSounds("cancel")`; the cleanup removes both listeners and releases with `"cancel"`, and the effect resets the closing-fade mark
    - Mirror `veilThickness` and `closing` into refs and consume them in effects that call `setVeil`, forward `veilCrossings` as `playCreak` calls, toggle `setHeartbeatActive`, and call `playSwell` only on a transition into `closing`, never on an initial mount already `closing` or `closed`
    - No `useMemo`, `useCallback` or `React.memo`
    - _Requirements: 4.2, 4.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.9, 5.10, 6.1, 6.2, 6.4, 6.5, 6.9, 7.1, 7.2, 7.3, 7.5, 7.6, 14.1, 14.2, 14.3, 14.4, 14.6, 14.7_

  - [x] 4.3 Create `components/sound/sound-toggle.tsx`
    - Client leaf using the existing `Button` (`variant="ghost"`, `size="icon"`), Phosphor `SpeakerHigh` and `SpeakerSlash`, `data-sound-toggle=""`, `aria-pressed={audioActive}`, a fixed accessible name "Séance sound", and `aria-description` only when `audioAvailable` is false
    - Click calls `notifyGesture()` then `setPreference(audioActive ? "off" : "on")`; no hard-coded colors
    - _Requirements: 2.2, 2.6, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 12.2_

  - [x]* 4.4 Write component tests for SoundProvider
    - Create `components/sound/sound-provider.test.tsx`: off by default and no `AudioContext` constructed, first-gesture activation via the toggle and via generic `pointerdown`, modifier-key `keydown` ignored, no double handling on the toggle, `localStorage` restore and throwing `localStorage`, unrecognized stored value, `AudioContext` undefined, server markup equals first client render with a stored `"on"`
    - _Requirements: 1.2, 1.3, 1.6, 1.7, 1.8, 1.9, 2.3, 2.4, 2.6, 2.7, 11.2, 11.4_

  - [x]* 4.5 Write tests for useSoundEngineEvents
    - Create `components/sound/use-sound-engine-events.test.tsx` with a spy engine in `engineRef` and a real `createTurnScope()`: many `reportBoardEvent` calls cause zero re-renders of the host and call the matching engine methods; `null` engine is a no-op; after `turn.skip()` a `glide` of 0, a `glow` and a `word` reach no `play*` method, `releaseEventSounds("skip")` is called once and `drift-off` still calls `closingFade()`; after `turn.cancel()` or a changed `turn`, `releaseEventSounds("cancel")` is called and later events are dropped; after `drift-off`, `glow` and `word` are dropped until the next turn; an engine method that throws does not escape; swell only on transition into `closing`
    - _Requirements: 5.5, 5.9, 5.10, 7.1, 7.3, 7.6, 14.2, 14.3, 14.4, 14.7_

  - [x]* 4.6 Write component tests for SoundToggle
    - Create `components/sound/sound-toggle.test.tsx`: `aria-pressed` reflects `audioActive`, Enter and Space activate like click, `aria-description` only when unavailable
    - _Requirements: 3.3, 3.4, 3.7, 3.9_

- [x] 5. Wire sound into the app
  - [x] 5.1 Mount the provider in `app/layout.tsx`
    - Render `<SoundProvider>{children}</SoundProvider>` inside `<ThemeProvider>`; keep the layout a Server Component (no `"use client"`, no other sound code)
    - _Requirements: 1.10, 11.4_

  - [x] 5.2 Add the toggle to both page headers
    - Render `<SoundToggle />` in the Veil_Screen header in `app/page.tsx` and the Seance_Screen header in `app/seance/page.tsx`; both pages stay Server Components
    - _Requirements: 3.1, 3.2, 12.2_

  - [x] 5.3 Report board events from `components/seance/ouija-board.tsx`
    - Add the optional prop `reportBoardEvent?: (event: BoardSoundEvent) => void` (type import only) and mirror it into a ref in the existing effect that mirrors `onSequenceFinished`, so the actuator built once in the effect calls the latest function
    - Keep every existing actuator call and add the report to all four callbacks, each right after its `if (!alive) return` guard and before any early return: `moveTo(position, durationMs)` reports `glide`, `glow(key, durationMs)` reports `glow`, `driftOff()` reports `drift-off`, and `hesitate(durationMs)` reports `hesitate`. Do not drop the `hesitate` report
    - Leave the motion code, `lib/board/driver.ts`, the schedule, `TurnScope` behavior and actuator calls unchanged; no new component state
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.10, 6.8, 7.2_

  - [x] 5.4 Treat spirit selection as a gesture in `components/veil-screen/spirit-picker.tsx`
    - Call `notifyGesture()` from `useSound()` when a Spirit is selected, before navigation
    - _Requirements: 2.4, 2.5_

  - [x] 5.5 Feed veil, phase and turn into the sound hook from `components/seance/board.tsx`
    - Call `useSoundEngineEvents({ veilThickness, closing: phase === "closing", turn })` and pass the returned `reportBoardEvent` to `OuijaBoard`; reloading a `closed` session (no `turn`) reports no board event and plays no swell, heartbeat or creak
    - _Requirements: 4.6, 5.5, 5.9, 6.4, 7.1, 7.3_

  - [ ]* 5.6 Add the optional word tick *(superseded by `spirit-voices`: `PoeticReveal` was removed, this task is closed as not applicable)*
    - In `components/seance/poetic-reveal.tsx` add the optional prop `onWordRevealed?: () => void`, store it in the existing `latest` ref effect and call it from the `onReveal` callback passed to `startRevealLoop`, once per newly shown word; no change to timing, gating or state
    - In `components/seance/board.tsx` pass `() => reportBoardEvent({ type: "word" })` to both `PoeticReveal` elements
    - _Requirements: 5.6, 5.10, 7.6, 14.2_

  - [x]* 5.7 Write integration test for board wiring
    - Create `components/seance/board-sound.test.tsx`: with a spy engine, actuator calls reach `playHesitation`, `playSlide` and `playChime` with the same durations, a word pause plays nothing, a skip releases Event_Sounds and plays nothing extra, a veil drop across 50 and 20 plays two creaks, a closed session produces no engine calls
    - _Requirements: 5.1, 5.2, 5.4, 5.5, 5.9, 6.1, 6.2, 6.3, 7.3, 14.1, 14.2_

- [x] 6. Final checkpoint - Ensure all tests pass
  - Run `npm run test`, `npm run typecheck` and `npm run lint`. Confirm `package.json` gained no dependencies, `git diff` shows no change under `lib/board/` or to `lib/sound/mapping.ts`, `app/layout.tsx` has no `"use client"`, and no `useMemo`, `useCallback` or `React.memo` appears under `components/sound` or `lib/sound`. Ensure all tests pass, ask the user if questions arise.

- [x] 7. Atmosphere: reverb, scrape, pan and dead air
  - [x] 7.1 Add pure helpers to `lib/sound/mapping.ts`: `panForBoardX`, `scrapeCentreHz`, `slideSpeed`, `scrapeSchedule`, `createSeededRandom` and their named constants
    - _Requirements: 17.1, 17.2, 17.4, 18.1_
  - [x] 7.2 Add the room reverb to `lib/sound/engine.ts`: generated 2.5 s stereo impulse response, `ConvolverNode`, wet send of at most 0.35 from Event_Sounds, injected `random`
    - _Requirements: 16.1, 16.2, 16.3, 16.4_
  - [x] 7.3 Rebuild the slide as stick-slip scrape with the centre frequency following the speed
    - _Requirements: 17.1, 17.2, 17.3_
  - [x] 7.4 Pan the slide: `StereoPannerNode` in the slide, `SlideOptions`, `x` and `distance` on the glide event, reported from `moveTo` in `ouija-board.tsx` and forwarded by the hook
    - _Requirements: 18.1, 18.2_
  - [x] 7.5 Add dead air: shared `duck` gain, duck while a hesitation plays, restore over 400 ms, restore at once on skip and cancel
    - _Requirements: 19.1, 19.2, 19.3, 19.4_
  - [x] 7.6 Write tests with literal values and seeded randomness: `lib/sound/mapping.scrape.test.ts` (examples and properties), the atmosphere block in `lib/sound/engine.test.ts`, the hook and board wiring tests; re-run the mutation checks
    - _Requirements: 16 to 19_
## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP; the seven property tests (1.2 to 1.7 and 2.3) are required.
- Each task references specific requirements for traceability.
- Checkpoints 3 and 6 run `npm run typecheck` and `npm run lint` as well as the tests.
- Property tests validate the universal properties in the design; unit and component tests cover examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1"] },
    { "id": 2, "tasks": ["1.3", "2.2"] },
    { "id": 3, "tasks": ["1.4", "1.8", "2.3", "2.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["3"] },
    { "id": 8, "tasks": ["4.1"] },
    { "id": 9, "tasks": ["4.2", "4.3"] },
    { "id": 10, "tasks": ["4.4", "4.5", "4.6", "5.1", "5.2", "5.3", "5.4"] },
    { "id": 11, "tasks": ["5.5"] },
    { "id": 12, "tasks": ["5.6"] },
    { "id": 13, "tasks": ["5.7"] },
    { "id": 14, "tasks": ["6"] },
    { "id": 15, "tasks": ["7.1"] },
    { "id": 16, "tasks": ["7.2", "7.3", "7.4", "7.5"] },
    { "id": 17, "tasks": ["7.6"] }
  ]
}
```
