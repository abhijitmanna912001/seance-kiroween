# Design Document

> **Superseded by `spirit-voices` (Requirement 9 and `design.md` section 2, Route A):** the poetic reply is no longer rendered, so `PoeticReveal` is gone and the word tick no longer plays. `playWordTick` and the `word` event stay in the engine and keep their tests, dormant. The dead-air duck is unaffected (it is keyed to hesitation voices from the board sequence).

> **Superseded by `spirit-voices` Group 5 (dread sound), for the closing swell and the drone:** the closing swell is gone. The engine has no `playSwell`; `playGoodbye` plays a tape stop on the drone (pitch falls to a quarter and fades over 2.5 s) and then one low toll, starting at the drift-off, and `closingFade` now only covers the silent close of a reloaded closed session. The ambient drone is no longer two sine oscillators at 55 and 55.7 Hz: it is two detuned triangle oscillators around 55 Hz plus a minor second that fades in with dread. Reason: the play-test found the sound not scary enough, and a rising swell fights a falling pitch. New layers (whispers, a riser with an impact, a wood creak) are specified in `spirit-voices` Requirements 25 to 35. Requirement and design text below that describes the swell or the old drone is kept as history. The heartbeat, veil creaks, event sounds, caps and limiter are unchanged.

## Overview

Séance sound design adds a fully synthesized, client-only soundscape that is
off until a visitor asks for it. Two new modules carry the whole feature:

- `lib/sound/mapping.ts` — pure functions (`soundMapping`, constants) that
  turn Veil_Thickness into Drone_Gain, Wind_Filter_Frequency and
  Heartbeat_Rate. No DOM, no Web Audio API, fully unit- and property-testable
  in Node.
- `lib/sound/engine.ts` — the Audio_Engine. Owns the `AudioContext`, the
  Master_Gain, the ambient layer (drone + wind), the shared noise buffer, and
  every One_Shot_Voice (hesitation creak, slide, chime, word tick, veil creak,
  heartbeat beat, swell). Exposes an imperative API (`setVeil`,
  `playHesitation`, `playSlide`, `playChime`, `playWordTick`, `playCreak`,
  `setHeartbeatActive`, `playSwell`, `closingFade`, `releaseEventSounds`,
  `fadeIn`, `fadeOut`, `resume`, `dispose`) and takes a constructed `AudioContext` from its caller rather
  than creating one itself, so the gesture-synchronous creation rule in
  Requirement 10 lives at the call site, not inside the lazily-loaded module.

A new `components/sound/sound-provider.tsx` client component owns the
Sound_Preference, Audio_Active, Audio_Available, the page-level
Gesture_Listeners, and the lazy `import("@/lib/sound/engine")`. It is mounted
once in `app/layout.tsx`, inside `<ThemeProvider>`, wrapping `{children}`, so
it survives every navigation between `/` and `/seance` (Requirement 1.10) the
same way `ThemeProvider` already does. `app/layout.tsx` stays a Server
Component: its only sound-related change is rendering
`<SoundProvider>{children}</SoundProvider>`. Nothing else sound-related is
added to it.

Two approved constraints shape the whole design (restated under
Implementation Constraints below):

1. `SoundProvider` never reads `localStorage` or touches
   `window`/`AudioContext` during render. The stored preference and
   availability are read in an effect after mount, so the server render and
   the first client render are identical (no hydration mismatch).
2. `useSoundEngineEvents` forwards board events to the engine through refs and
   effects, never through component state, so a board event (a glide, a glow or a
   revealed word) causes zero extra re-renders. No manual `useMemo`, `useCallback` or `React.memo`.

A new `components/sound/sound-toggle.tsx` renders the Sound_Toggle using the
existing `Button` (shadcn, `icon` size, `ghost` variant) and Phosphor's
`SpeakerHigh`/`SpeakerSlash` icons. It is placed on the Veil_Screen header
(`app/page.tsx`) and the Seance_Screen header (`app/seance/page.tsx`), both of
which are Server Components, so the toggle itself is the client leaf, exactly
like `SpiritPicker` and `NewSeanceButton` already are.

`lib/board/driver.ts`, `sequence.ts`, `timing.ts`, `turn-scope.ts` and
`reveal-schedule.ts` are not changed, and neither is the `BoardActuator`
interface. `OuijaBoard` already owns the only `BoardActuator` implementation
(`moveTo(position, durationMs)`, `glow(key, durationMs)`, `driftOff()`,
`hesitate(durationMs)`), so the sound code is reached from those four
callbacks through a `reportBoardEvent` function. The sound code also listens
to the `TurnScope` for skip and cancel. The only edit outside the sound
modules, `OuijaBoard`, `Board` and the layout and page headers is an optional
`onWordRevealed` callback on `PoeticReveal`, used by the optional word tick. *(Superseded: `PoeticReveal` was removed.)*
`lib/sound/mapping.ts` is unchanged by this update: the new sounds need no new
veil mapping, and their constants live in `lib/sound/engine.ts`.

## Architecture

```mermaid
graph TD
    RootLayout["app/layout.tsx"] --> SoundProvider
    SoundProvider -- "React Context" --> SoundToggle["components/sound/sound-toggle.tsx"]
    SoundProvider -- "React Context (engineRef)" --> UseSoundEngineEvents["useSoundEngineEvents() hook (refs + effects only)"]
    SoundProvider -- "dynamic import()" --> Engine["lib/sound/engine.ts (Audio_Engine)"]
    Engine --> Mapping["lib/sound/mapping.ts (pure Sound_Mapping)"]
    Engine --> WebAudio[("Web Audio API")]

    BoardDriver["lib/board/driver.ts (createBoardSequenceDriver)"] -- "hesitate / moveTo / glow / driftOff" --> OuijaBoard["components/seance/ouija-board.tsx (BoardActuator)"]
    OuijaBoard -- "reportBoardEvent(...) from each actuator callback" --> UseSoundEngineEvents
    PoeticReveal["components/seance/poetic-reveal.tsx"] -- "onWordRevealed (optional)" --> Board
    TurnScope["lib/board/turn-scope.ts"] -- "onSkip, signal abort" --> UseSoundEngineEvents
    Board["components/seance/board.tsx"] -- "veilThickness, closing, turn, reportBoardEvent" --> UseSoundEngineEvents
    SpiritPicker["components/veil-screen/spirit-picker.tsx"] -- "selection = User_Gesture" --> SoundProvider
```

- `SoundProvider` never imports `lib/sound/engine.ts` at module scope; it
  imports it only inside the first-gesture handler, satisfying 1.3 and 1.5.
- `lib/sound/mapping.ts` has zero imports from React or the DOM, so it can be
  property-tested in plain Node under Vitest without `jsdom`.
- `lib/sound/engine.ts` depends only on the `AudioContext`/`AudioNode`
  surface it is handed — in production that is the real browser API, in
  tests it is a small fake described in Testing Strategy. It never touches
  `window`, `document` or React.
- Board event reporting is push-based. `OuijaBoard` calls `reportBoardEvent`
  from inside the actuator callbacks that the driver already calls, so
  `lib/board/driver.ts`'s control flow, schedule and `BoardActuator` calls are
  untouched (Requirement 5.10). Skip and cancel reach the engine through
  `TurnScope.onSkip` and `TurnScope.signal`, never through the driver.

## Components and Interfaces

### `lib/sound/mapping.ts`

```ts
export const MASTER_GAIN_CAP = 0.3 // Master_Gain_Cap, <= 0.3 per Req 8.1
export const FADE_TIME_MS = 400 // Fade_Time, 200–1000 ms per Req 8
export const HEARTBEAT_ONSET = 20 // Heartbeat_Onset
export const HEARTBEAT_BPM_AT_ONSET = 60
export const HEARTBEAT_BPM_MAX = 110
export const DRONE_GAIN_MIN = 0
export const DRONE_GAIN_MAX = 1
export const WIND_FREQ_MIN_HZ = 100
export const WIND_FREQ_MAX_HZ = 8000
export const VEIL_CROSSING_THRESHOLDS = [50, 20] as const

export interface SoundMappingResult {
  droneGain: number
  windFilterFrequencyHz: number
  heartbeatBpm: number
}

/** Pure. Accepts any number, including out-of-range, NaN and infinities. */
export function soundMapping(veilThickness: number): SoundMappingResult

/**
 * Pure. Returns the Veil_Crossing thresholds crossed when `veilThickness`
 * moves from `previous` to `next` (previous > threshold >= next), in the
 * order they are crossed. Empty when `next` is not <= `previous` (rising or
 * restored) or neither threshold is crossed.
 */
export function veilCrossings(previous: number, next: number): number[]
```

`soundMapping` reuses `clampVeil` from `lib/board/atmosphere.ts` for its
clamping step (Requirement 13.8 says the mapping must agree with it), and
treats `NaN` as 100 before clamping, matching Requirement 13.3. Internally it
is three independent linear interpolations plus the clamp/NaN guard, so the
whole module stays a handful of straight-line functions.

### `lib/sound/engine.ts`

```ts
export const EVENT_SOUND_CAP = 8
export const VOICE_CAP = 12
export const SKIP_FADE_MS = 150 // Requirement 14.1
export const CANCEL_RELEASE_MS = 30 // Requirement 14.4
export const WORD_TICK_MIN_GAP_MS = 80 // Requirement 5.6

export interface AmbientSoundHandle {
  /** Ramp Drone_Gain / Wind_Filter_Frequency from the Sound_Mapping. */
  setVeil(veilThickness: number): void
  /** Event_Sounds. Each no-ops past the caps. Lengths follow the arguments. */
  playHesitation(durationMs: number): void // plays nothing when durationMs <= 0
  playSlide(durationMs: number): void // plays nothing when durationMs <= 0
  playChime(durationMs?: number): void // defaults to DWELL_MS
  playWordTick(): void // drops a tick closer than WORD_TICK_MIN_GAP_MS
  /** Veil creak (not an Event_Sound). */
  playCreak(): void
  /** Starts/stops the heartbeat scheduler; rate is read from last setVeil(). */
  setHeartbeatActive(active: boolean): void
  /** Starts the closing swell (Req 7.1). Idempotent per session. */
  playSwell(): void
  /** Req 7.2: fades swell, heartbeat and ambient to silence over BOARD_FADE_MS. */
  closingFade(): void
  /**
   * Req 14. Releases every live Event_Sound: "skip" with a SKIP_FADE_MS fade,
   * "cancel" within CANCEL_RELEASE_MS. Leaves ambient, heartbeat, veil creaks
   * and the swell alone. Idempotent.
   */
  releaseEventSounds(mode: "skip" | "cancel"): void
  /** Req 8: fades Master_Gain to cap / to 0, optionally suspending after. */
  fadeIn(): void
  fadeOut(options?: { suspend?: boolean }): Promise<void>
  resume(): Promise<void>
  /** Stops everything, disconnects every node, closes the AudioContext. */
  dispose(): Promise<void>
}

/** Constructs the ambient layer + voice pool on an existing AudioContext. */
export function createSoundEngine(context: AudioContext): AmbientSoundHandle
```

`createSoundEngine` is the only export that touches Web Audio nodes. It:

- builds the Master_Gain once, routed through a limiter (DynamicsCompressor) to `context.destination`;
> **Superseded:** the drone is now three triangle oscillators through a lowpass (see the note at the top).

- builds the drone (two detuned oscillators through a gain node) and the
  wind (one `AudioBufferSourceNode` with `loop = true`, reading the shared
  noise buffer, through a `BiquadFilterNode` lowpass) as the Ambient_Baseline,
  started once and left connected for the engine's lifetime — only their gain
  and filter frequency change, so "ambient layer" never needs to be
  recreated per Veil_Thickness change (Requirement 4.2);
  cap enforcement.
- creates exactly one `AudioBuffer` of band-limited noise per context and
  hands it to the wind source and to every noise-based voice (Requirement
  9.3), satisfying "exactly one noise buffer created" in 9.8;
- keeps two small live-voice registries: Event_Sounds (hesitation creaks,
  slides, chimes, word ticks) capped by `EVENT_SOUND_CAP = 8`, and all
  One_Shot_Voices (Event_Sounds, veil creaks, heartbeat beats, swell) capped by
  `VOICE_CAP = 12`, implementing the admission/eviction order from Requirement
  9.4–9.6 as one `admitVoice(kind)` function reused by every `play*` method;
- schedules every voice's `stop()` using the Web Audio clock
  (`source.stop(context.currentTime + releaseEnd)`) and also listens for
  `ended` to disconnect and remove it from the registry, so the normal path
  (9.1), a forced eviction (9.4–9.6) and `releaseEventSounds` (14.5) all end up
  at the same cleanup function;
- implements `releaseEventSounds` by ramping each live Event_Sound's own gain
  to 0 over `SKIP_FADE_MS` or `CANCEL_RELEASE_MS` and moving its stop time up
  to the end of that ramp, then running the shared cleanup.

### `components/sound/sound-provider.tsx` (new, client)

```ts
export type SoundPreference = "on" | "off"

export interface SoundContextValue {
  preference: SoundPreference
  audioActive: boolean
  audioAvailable: boolean
  setPreference(next: SoundPreference): void
  /** For components that need to report a User_Gesture explicitly, e.g. spirit selection. */
  notifyGesture(): void
  /**
   * Ref, not state. `.current` is null until the engine module has loaded and
   * an AudioContext exists. Consumers read it only in event handlers and
   * effects, never during render, so engine creation/disposal does not
   * re-render board components.
   */
  engineRef: RefObject<AmbientSoundHandle | null>
}

export const SoundContext: React.Context<SoundContextValue | null>
export function SoundProvider({ children }: { children: ReactNode }): JSX.Element
export function useSound(): SoundContextValue
```

Internals, mapped to requirements:

- State: `preference` (`useState("off")`), `audioActive` (`useState(false)`)
  and `audioAvailable` (`useState(true)`) all start with fixed literal
  initial values, so the server render and first client render match. Nothing
  in the render body or in a `useState` initializer reads `localStorage`,
  `window` or `AudioContext`. A single mount `useEffect` then restores
  `preference` from `localStorage` (Requirement 1.7's "after hydration"),
  wrapped in try/catch per 1.6/1.8, falling back to `"off"` for an
  unrecognized stored value per 1.9, and detects `AudioContext` support to
  set `audioAvailable`. The live `AudioContext`/`AmbientSoundHandle` pair
  lives in refs (exposed as `engineRef`), since React does not need to
  re-render on them.
- No `useMemo`/`useCallback`: per the project's React Compiler convention,
  `notifyGesture` and `setPreference` are plain functions defined in the
  component body; the compiler memoizes what it needs to.
- Gesture handling: one `useEffect`, active exactly while
  `preference === "on" && !audioActive`, attaches one-shot `pointerdown` and
  `keydown` listeners on `document` (capture: false, since Requirement 2.6
  needs the Sound_Toggle's own click/keydown handler to be distinguishable —
  the listener checks `event.target.closest('[data-sound-toggle]')` and
  ignores it, and checks `event.key` against the modifier-key list for
  2.7). The effect's cleanup removes the listeners, so unmount (2.9),
  `preference` turning off (2.9), and the "first gesture handled" early
  return inside the handler (2.8 — handled by calling a `removeListeners()`
  closure from inside itself) all funnel through one place.
- First-gesture / toggle-activation handler (`startAudio`): synchronously
  (inside the event handler, before any `await`) does
  `audioContextRef.current ??= new AudioContext()` and calls
  `.resume()`, matching Requirement 10.2's ordering. It then sets
  `audioActive = true` optimistically-after-resume (awaiting the resume
  promise; on rejection per 2.10 it resets `audioActive` to `false` and
  re-attaches listeners instead of throwing). Only after `resume()` settles
  does it `await import("@/lib/sound/engine")` and call `createSoundEngine`,
  satisfying 1.5 (load only on first turn-on) and 10.2 (construct/resume
  before the import settles — the import is kicked off after, not before,
  resume is requested, and nothing about resume depends on the import
  finishing).
- `onvisibilitychange` and AudioContext `onstatechange` listeners (attached
  once an engine exists) implement Requirement 8.5/8.6 and 10.3/10.4 by
  calling the engine's `fadeOut`/`resume`+`fadeIn` and toggling
  `audioActive`.
- Route changes: the provider reacts to `veilThickness`/`sessionStatus`
  indirectly — it does not itself know about routes. Requirement 8.4 ("route
  change begins" fade) is implemented by `SoundProvider` watching
  `usePathname()` requires `use client`; it is already a client component,
  so a `useEffect` keyed on `usePathname()` calls `fadeOut`/`fadeIn` around
  the transition. Because Cache Components keeps the previous route's tree
  mounted (bfcache-style), this is a pathname change, not a mount/unmount, so
  it is the correct signal for "a route change begins."

### `components/sound/sound-toggle.tsx` (new, client)

A small wrapper around `Button`:

```tsx
export function SoundToggle() {
  const { preference, audioActive, audioAvailable, setPreference, notifyGesture } = useSound()
  ...
  <Button
    type="button"
    variant="ghost"
    size="icon"
    data-sound-toggle=""
    aria-pressed={audioActive}
    aria-label={audioActive ? "Mute the séance" : "Unmute the séance"}
    aria-description={!audioAvailable ? "Sound is unavailable in this browser" : undefined}
    onClick={() => { notifyGesture(); setPreference(audioActive ? "off" : "on") }}
  >
    {audioActive ? <SpeakerHigh aria-hidden /> : <SpeakerSlash aria-hidden />}
  </Button>
}
```

`data-sound-toggle` is the marker the Gesture_Listeners check to satisfy
Requirement 2.6 (exactly one toggle action, no double-handling from the
page-level listeners). The native `<button>` rendered by `ButtonPrimitive`
already gives Enter/Space activation and a visible focus ring via the
existing `focus-visible:ring-2` classes in `buttonVariants`, covering
Requirement 3.3/3.5 with no new CSS. No hard-coded colors are introduced;
`SpeakerHigh`/`SpeakerSlash` inherit `currentColor` like every other icon in
the app.

### Board event wiring — `components/seance/ouija-board.tsx`

`OuijaBoard` implements the `BoardActuator` that `createBoardSequenceDriver`
calls. It gains one optional prop, `reportBoardEvent?: (event: BoardSoundEvent) => void`,
mirrored into a ref in the existing effect that already mirrors
`onSequenceFinished`. The actuator object is built once in an effect, so it
reads the ref and always calls the latest function. All four callbacks report,
each right after its `if (!alive) return` guard and before any early return for
reduced motion or a zero duration, so every path is reported and the engine
alone decides what is silent:

```ts
moveTo(position, durationMs = 0) {
  if (!alive) return
  reportRef.current?.({ type: "glide", durationMs })
  /* unchanged motion code */
},
glow(key, durationMs = DWELL_MS) {
  if (!alive) return
  reportRef.current?.({ type: "glow", durationMs })
  /* unchanged glow code */
},
driftOff() {
  if (!alive) return
  reportRef.current?.({ type: "drift-off" })
  /* unchanged drift code */
},
hesitate(durationMs) {
  if (!alive) return
  reportRef.current?.({ type: "hesitate", durationMs })
  /* unchanged hesitation code */
},
```

`reportBoardEvent` never throws (Requirement 5.10), so the motion code after it
always runs. Nothing else in `ouija-board.tsx` changes.

`reportBoardEvent` comes from `useSoundEngineEvents()` in
`components/sound/use-sound-engine-events.ts`, called by `Board`
(`components/seance/board.tsx`), which passes it down to `OuijaBoard` and to the
two `PoeticReveal` elements. `Board` also passes `veilThickness`, `closing`
(`boardPhase === "closing"`) and `turn`, since the ambient layer, veil
crossings, heartbeat, swell and the skip and cancel handling are driven by
those values.

```ts
// components/sound/use-sound-engine-events.ts
export type BoardSoundEvent =
  | { type: "hesitate"; durationMs: number }
  | { type: "glide"; durationMs: number }
  | { type: "glow"; durationMs?: number }
  | { type: "word" }
  | { type: "drift-off" }

export function useSoundEngineEvents(input: {
  veilThickness: number
  closing: boolean
  turn: TurnScope | null
}): { reportBoardEvent(event: BoardSoundEvent): void }
```

#### Mapping from board events to sounds

| Board_Event | Source | Engine call | Sound |
| --- | --- | --- | --- |
| hesitate | `hesitate(durationMs)` | `playHesitation(durationMs)` | Creak audible on small speakers: two detuned sawtooth oscillators gliding 200 to 160 Hz (fundamental above 120 Hz), through a low-pass at about 1.1 kHz, plus a little band-passed noise near 1 kHz. Length is `durationMs`, at most `HESITATION_MAX_MS`. Nothing when `durationMs <= 0`. |
| glide | `moveTo(position, durationMs)` | `playSlide(durationMs)` | Planchette slide: shared noise buffer through a band-pass filter that sweeps 300 to 1800 Hz, with a smooth envelope, peak about 0.45. Length is `durationMs`, at most `GLIDE_MS`. Nothing when `durationMs <= 0`. |
| glow (dwell) | `glow(key, durationMs)` | `playChime(durationMs)` | Chime: two sine partials near 880 and 1320 Hz with a soft exponential decay, peak about 0.35. Length is `durationMs`, from 20 ms to `DWELL_MS`. |
| word pause, rest | none | none | Silent. The driver makes no actuator call for them. |
| drift-off | `driftOff()` | `closingFade()` | No new voice. Swell, heartbeat and ambient fade to silence over `BOARD_FADE_MS`. |
| word (optional, *superseded: never fired now*) | `PoeticReveal` `onWordRevealed` | `playWordTick()` | Quiet tick of 60 ms or less, at most one per `WORD_TICK_MIN_GAP_MS`. |

Every voice must be audible on small speakers (Requirement 15): fundamental
energy above 120 Hz, plus harmonics, a click or a mid-band layer. Peak gains
(before Master_Gain): tick 0.04, chime 0.35, slide 0.45, hesitation creak and
veil creak 0.4, beat 0.5, swell 0.5. The contract is their order
(Requirement 5.7): word tick < chime < slide and each creak. The veil creak
uses the same recipe as the hesitation creak (fundamental 210 to 150 Hz).
The heartbeat beat is a 62 to 40 Hz thump plus a 900 Hz click of 30 ms. The
swell is a bass chord plus a mid-band tone and noise rising from 200 to 1200 Hz.
The declared peaks that can sound together at veil 0 are drone 1.0, wind 0.3,
swell 0.5, beat 0.5, creak 0.4, slide 0.45 and chime 0.35, which sum to 3.5;
times the 0.3 cap that is 1.05, so the master bus ends in a DynamicsCompressor
used as a limiter (threshold -3 dB, ratio 20). Master_Gain stays capped at
`MASTER_GAIN_CAP` (0.3) and every voice counts toward `EVENT_SOUND_CAP` and
`VOICE_CAP`. The engine, not the driver, owns the durations-of-zero rule, so
reduced motion (where the driver reports glides of 0 ms and no hesitation) plays
chimes only and no sound is muted by the preference (Requirement 12.1). With
sound off, `engineRef.current` is null and every report is a no-op.

### Atmosphere: reverb, scrape, pan and dead air
`createSoundEngine(context, { random })` takes an injected random generator
(default `Math.random`). Tests pass `createSeededRandom(seed)` from
`lib/sound/mapping.ts`, so the noise buffer, the impulse response and every
scrape schedule are deterministic.
- **Room reverb (Requirement 16).** At creation the engine fills one stereo
  `AudioBuffer` of 2.5 s with noise times `exp(-6.9 * i / N)` (-60 dB), puts it
  in one `ConvolverNode` that feeds the master, and creates a wet send gain of
  0.3 (`REVERB_WET`, never above `REVERB_WET_MAX` 0.35) into it. `startVoice`
  connects each Event_Sound envelope to the master (dry, unity) and to the wet
  send. Creaks, beats and the swell are dry.
- **Scrape (Requirement 17).** `scrapeSchedule(durationMs, averageSpeed,
  random)` in `lib/sound/mapping.ts` returns steps `{ atMs, level, centreHz }`.
  Segments last 25 to 90 ms and alternate at random between stick levels (0.1
  to 0.35) and slip levels (0.65 to 1). `centreHz` is `scrapeCentreHz` of a
  bell-shaped speed `mean * pi/2 * sin(pi * t / T)`, 300 Hz at rest to 1800 Hz at
  0.1 units per ms. The slide graph is noise, band-pass, a friction gain that
  takes the levels with 4 ms jumps, a stereo panner, then the voice envelope
  (peak 0.45), so the level never exceeds the ceiling.
- **Pan (Requirement 18).** `panForBoardX(x)` maps 0 to `BOARD_WIDTH` to -0.8 to
  0.8 (clamped, 0 for NaN). The `glide` Board_Event carries `x` and `distance`
  from `moveTo` (the distance is measured from the motion values before the
  animation starts). The hook calls `playSlide(durationMs, { x, distance })`
  and keeps the one-argument call when the event has neither.
- **Dead air (Requirement 19).** One `duck` gain sits after the drone and wind
  gains, so `setVeil` and `closingFade` keep driving those gains. A hesitation
  voice ramps `duck` to 0.1 over 150 ms. When the last live hesitation voice is
  cleaned up, `duck` ramps to 1 over 400 ms. `releaseEventSounds` ramps it to 1
  over 5 ms, because skip and cancel mark the voices as releasing first.
#### Skip, cancel and gating

`TurnScope.skip()` finishes everything at once: the board settles with one
`moveTo(position, 0)` and one `glow(key)` (plus `driftOff()` for GOODBYE), and
`PoeticReveal` shows every complete word. `cancel()` stops everything and
aborts `scope.signal`. The hook follows both:

- One effect keyed on `turn` subscribes with `turn.onSkip(() => engine.releaseEventSounds("skip"))`
  and `turn.signal.addEventListener("abort", () => engine.releaseEventSounds("cancel"))`.
  Its cleanup removes both listeners and also releases with `"cancel"`, because
  a changed `turn` or an unmounted board means the old turn is over. The same
  effect resets a `closingBegun` ref.
- `reportBoardEvent` drops `hesitate`, `glide`, `glow` and `word` events when
  `turn` is null, `turn.skipped` or `turn.cancelled` is true, or `closingBegun`
  is set. `TurnScope.skip()` sets `skipped` before it notifies listeners, so
  the settle calls from `driver.settle()` are dropped whatever the order of the
  listeners. The same rule silences the GOODBYE sequence of a closing exchange
  that is played after a Skip, and the final text revealed after a Skip.
- A `drift-off` event is never dropped by the skipped check, so a skipped
  GOODBYE still starts the Closing_Fade. It calls `engine.closingFade()` and
  sets `closingBegun`, which silences word ticks and chimes for the rest of that
  turn, including the final text reveal (Requirement 7.6).
- The ambient layer, heartbeat, veil creaks and swell are not touched by skip
  or cancel (Requirement 14.6).
- The closing exchange sounds as: reply sequence (Event_Sounds), reply reveal
  (optional word ticks), GOODBYE sequence (a slide and a chime), `driftOff`
  (Closing_Fade), then the final text, which is silent.

Forwarding rules (no component state anywhere in this path):

- `reportBoardEvent` reads `engineRef.current` and the turn from refs at call
  time and calls the matching engine method directly inside a try/catch. It is
  called from the driver's timers and from the reveal loop, not from render, so
  a board event triggers no React state update and no re-render.
- `veilThickness` and `closing` are mirrored into refs and consumed in
  `useEffect`s that call `engineRef.current?.setVeil(...)`, the crossing logic
  and `playSwell()`. These effects run only when those values change.
- The hook calls no `setState` and exposes nothing derived from engine state. It
  is a no-op when `engineRef.current` is `null` (sound off or not yet started).
- `reportBoardEvent` is a plain function; no `useCallback`, `useMemo` or
  `React.memo` is used (React Compiler handles stability).

#### Optional word tick: `components/seance/poetic-reveal.tsx` *(superseded: the component was removed and no word tick plays)*

`PoeticReveal` gains an optional `onWordRevealed?: () => void`. It is stored in
the existing `latest` ref effect and called from the `onReveal` callback that
`startRevealLoop` already receives, once per newly shown word. Skip shows words
without that callback, so a Skip plays no word tick. `Board` passes
`() => reportBoardEvent({ type: "word" })` to both `PoeticReveal` elements. No
timing, gating or state in `PoeticReveal` changes.

### Veil crossings, heartbeat and closing — where they live

- `Board` tracks the previous `veilThickness` it saw in a ref and, on each
  change, calls `veilCrossings(previous, next)` from `lib/sound/mapping.ts`
  and forwards any crossings plus the new veil value to the sound engine via
  `useSoundEngineEvents`. This keeps the crossing-detection pure function
  testable in isolation (Requirement 13) while the "spaced by >= 500 ms"
  sequencing (6.3) is the engine's job when it receives two crossings in one
  call — it schedules the second creak's start 500 ms after the first's.
- The engine's own `setVeil` call both ramps the ambient layer and decides
  heartbeat on/off from `veilThickness <= HEARTBEAT_ONSET`, so `Board` does
  not need separate heartbeat logic; it only needs to forward veil values and
  the `boardPhase === "closing"` transition (for `playSwell()`, Requirement
  7.1) and the driver's `driftOff` report (for the Closing_Fade, Requirement
  7.2, which already arrives through `reportBoardEvent`).
- Reloading a `closed` or `closing` session shows the stored final message with
  `turn` null: `Board` renders `ApparitionText`, the driver never plays and no
  `PoeticReveal` mounts, so no board event is reported and no Event_Sound plays
  (Requirement 5.9). Requirement 7.3 additionally needs the engine (when sound
  was already on) to see the initial phase as closed and play no swell, which
  holds because `Board` only calls `playSwell()` on a phase *transition* into
  `"closing"`, never on an initial mount already in `"closing"` or `"closed"`.
  The swell has a bounded lifetime, so it may already have ended when `driftOff`
  arrives after the reply, the reveal and the GOODBYE sequence. The Closing_Fade
  then fades whatever is still playing.

## Data Models

No persisted or server-side data model changes. Two small client-only shapes:

```ts
// lib/sound/mapping.ts
interface SoundMappingResult {
  droneGain: number // 0..1
  windFilterFrequencyHz: number // 100..8000
  heartbeatBpm: number // 0..110
}

// components/sound/sound-provider.tsx
type SoundPreference = "on" | "off"
```

`SoundPreference` is the only thing written to `localStorage`, under a single
key (`"seance:sound"`), as the literal string `"on"` or `"off"`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies to `lib/sound/mapping.ts` (a pure function with a large numeric
domain and several universal relationships required by Requirement 13) and
to the Audio_Engine's voice/resource lifecycle (Requirement 9.8 explicitly
asks for a fast-check property test against a fake `AudioContext`). Property
reflection below removes duplicate framings of the same underlying
properties (Requirements 4 and 6 restate the same monotonicity/boundedness
rules that Requirement 13 states formally; they are written once each).

### Property 1: Sound_Mapping totality

For all numbers `v` (including negative values, values above 100, `NaN`,
`Infinity` and `-Infinity`), `soundMapping(v)` returns an object whose
`droneGain`, `windFilterFrequencyHz` and `heartbeatBpm` are all finite
numbers.

**Validates: Requirements 4.5, 6.7, 13.2, 13.4**

### Property 2: Sound_Mapping bounds

For all numbers `v`, `soundMapping(v).droneGain` is between 0 and 1
inclusive, `soundMapping(v).windFilterFrequencyHz` is between 100 and 8000
inclusive, and `soundMapping(v).heartbeatBpm` is between 0 and
`HEARTBEAT_BPM_MAX` inclusive.

**Validates: Requirements 4.5, 6.7, 13.4**

### Property 3: Drone_Gain monotonicity

For all pairs of non-`NaN` numbers `a` and `b` with `a <= b`,
`soundMapping(a).droneGain >= soundMapping(b).droneGain`.

**Validates: Requirements 4.3, 13.5**

### Property 4: Wind_Filter_Frequency monotonicity

For all pairs of non-`NaN` numbers `a` and `b` with `a <= b`,
`soundMapping(a).windFilterFrequencyHz <= soundMapping(b).windFilterFrequencyHz`.

**Validates: Requirements 4.4, 13.6**

### Property 5: Heartbeat_Rate monotonicity and anchors

For all pairs of non-`NaN` numbers `a` and `b` with `a <= b`,
`soundMapping(a).heartbeatBpm >= soundMapping(b).heartbeatBpm`; and for all
numbers `v` with `0 <= v <= 20`, `soundMapping(v).heartbeatBpm` equals
`HEARTBEAT_BPM_AT_ONSET + (HEARTBEAT_BPM_MAX - HEARTBEAT_BPM_AT_ONSET) * (20 - v) / 20`.

**Validates: Requirements 6.6, 6.7, 13.7, 13.9**

### Property 6: Sound_Mapping agrees with clampVeil

For all non-`NaN` numbers `v`, `soundMapping(v)` deep-equals
`soundMapping(clampVeil(v))`.

**Validates: Requirements 13.8**

### Property 7: Voice lifecycle and resource caps

For all sequences of at least 200 mixed requests (hesitation creaks, slides,
chimes, word ticks, veil creaks, heartbeat beats, `releaseEventSounds("skip")`
and `releaseEventSounds("cancel")` calls, and at least one swell) issued to a
sound engine built on a fake `AudioContext`, after every requested voice has
been allowed to reach its scheduled end: the number of live connected nodes
equals the Ambient_Baseline node count; the number of live One_Shot_Voices
never exceeded the Voice_Cap at any point; the number of live Event_Sounds never
exceeded the Event_Sound_Cap at any point; the swell request was never dropped;
no Event_Sound that started before a release was still live once that release's
fade (`SKIP_FADE_MS` or `CANCEL_RELEASE_MS`) had elapsed; and exactly one noise
buffer was created on the fake context.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, 14.1, 14.4, 14.5**

## Implementation Constraints

Approved constraints that implementation and review must hold to:

1. **No render-time browser access; layout stays a Server Component.**
   `SoundProvider` must not read `localStorage` or touch
   `window`/`AudioContext` during render or in `useState` initializers. The
   stored preference and AudioContext availability are read in an effect
   after mount, so the server render and first client render match and
   hydration cannot mismatch. `app/layout.tsx` remains a Server Component
   that only renders `<SoundProvider>{children}</SoundProvider>` in addition
   to what it already renders. No other sound-related code is added there.
2. **Ref-and-effect event forwarding.** `useSoundEngineEvents` forwards board
   events to the engine through refs and effects, never through component
   state, so a board event (a glide, a glow or a revealed word) causes zero
   extra re-renders. The engine is
   exposed to consumers as `engineRef`, not as state. No manual `useMemo`,
   `useCallback` or `React.memo` (React Compiler is on).

## Error Handling

- **`AudioContext` unavailable** (11.2): `SoundProvider` checks
  `"AudioContext" in window` once, inside the mount effect (never during
  render), sets `audioAvailable = false` when absent, and every method the context exposes
  (`notifyGesture`'s internal start routine, `setPreference`) short-circuits
  to a no-op when `audioAvailable` is false, so the rest of the app never
  needs its own guard.
- **Construction/node-creation throws** (11.3, 10.5): every call that creates
  the `AudioContext` or that `createSoundEngine` makes while building nodes
  is wrapped in try/catch; a catch sets `audioAvailable`/`audioActive` to
  `false`, leaves `Board`, the stream and navigation untouched, and shows
  nothing to the visitor (no toast, no inline error — only the Sound_Toggle's
  `aria-pressed` reverts to `false`).
- **`resume()` rejects** (2.10, 10.5): handled in the gesture handler itself;
  resets `audioActive` to `false` and re-attaches Gesture_Listeners so the
  next gesture retries the whole sequence from scratch.
- **Dynamic `import()` rejects** (10.6): caught where it is awaited; sets
  `audioActive = false`, leaves `preference` untouched (so the next gesture,
  per the same code path as 2.4, retries the import), shows no error.
- **localStorage read/write throws** (1.8): both the restore-on-mount effect
  and `setPreference`'s persistence call are wrapped individually in
  try/catch; a failure only skips persistence/restoration, never surfaces to
  the visitor, and the in-memory `preference` state keeps working.
- **AudioContext state changes outside the provider's request** (10.3,
  10.4): the `onstatechange` listener compares the new state against a
  ref tracking "did we just request this transition"; an unrequested
  `suspended`/`interrupted` sets `audioActive = false` and re-attaches
  listeners, an unrequested return to `running` sets `audioActive = true`
  and ramps Master_Gain back up.
- **SSR and hydration** (11.4): `SoundProvider`'s initial state is always
  `preference: "off"`, `audioActive: false`, `audioAvailable: true`, with no
  access to `window`/`localStorage`/`AudioContext` during any render, so the
  first client render equals the server render; the
  `useEffect` that reads `localStorage` and attaches listeners only runs
  client-side after hydration, so server rendering never touches browser-only
  APIs and needs no environment variables.

## Testing Strategy

**Unit and integration tests** (Vitest + Testing Library, existing
`vitest.config.mts`):

- `lib/sound/mapping.test.ts`: unit tests for the exact anchor values
  (`soundMapping(100)`, `soundMapping(20)`, `soundMapping(0)`,
  `soundMapping(NaN)` equals `soundMapping(100)`) and for `veilCrossings`
  examples (no crossing on a rise, one crossing at 50, one at 20, both in one
  jump, none when already below both).
- `lib/sound/engine.test.ts`: example-based tests against the fake
  `AudioContext` for: peak gains ordered word tick < chime < slide and
  hesitation creak (Requirement 5.7, with literal minimum and target peaks, and per-voice checks of fundamentals, filters and partials for Requirement 15);
  `playHesitation`, `playSlide` and `playChime` last their `durationMs`, clamped
  as in Requirements 5.1 to 5.4, and the first two play nothing for a duration of
  0; a word tick closer than `WORD_TICK_MIN_GAP_MS` to the last is dropped;
  Master_Gain never exceeds `MASTER_GAIN_CAP`; `fadeIn`/`fadeOut` schedule a ramp
  of `FADE_TIME_MS`; `closingFade` ramps over `BOARD_FADE_MS`; `releaseEventSounds`
  fades Event_Sounds over `SKIP_FADE_MS` or `CANCEL_RELEASE_MS` and leaves
  ambient, heartbeat, veil creaks and the swell running, and is idempotent;
  `dispose()` stops every source and closes the context; two creaks requested
  together are scheduled >= 500 ms apart (Requirement 6.3).
- `components/sound/sound-provider.test.tsx` (Testing Library + jsdom): the
  off-by-default state and "no AudioContext constructed" assertion (1.2,
  1.3), first-gesture activation including the Sound_Toggle itself and a
  generic `pointerdown`, modifier-key `keydown` ignored (2.7), gesture on the
  toggle's own subtree not double-handled (2.6), localStorage restore and
  graceful degradation when `localStorage` throws (1.6–1.9), and
  `AudioContext` undefined simulated by deleting it from the test's `window`
  (11.2).
- `components/sound/use-sound-engine-events.test.tsx`: with a spy engine in
  `engineRef` and a real `createTurnScope()`, many `reportBoardEvent` calls
  cause zero re-renders of the host component (render-count assertion) and call
  the matching engine methods; a `null` `engineRef.current` is a no-op; after
  `turn.skip()` the settle calls (a `glide` of 0 and a `glow`) and `word` events
  reach no `play*` method, `releaseEventSounds("skip")` is called once, and a
  `drift-off` still calls `closingFade()`; after `turn.cancel()` or a changed
  `turn`, `releaseEventSounds("cancel")` is called and further events are
  dropped; after `drift-off`, `glow` and `word` events are dropped until the next
  turn; an engine method that throws does not escape `reportBoardEvent`; swell
  only on transition into `closing`.
- `components/sound/sound-provider.test.tsx` additionally asserts that
  server-rendered markup matches the first client render with a stored
  `"on"` preference (restore happens only after mount).
- `components/sound/sound-toggle.test.tsx`: `aria-pressed` reflects
  `audioActive`, keyboard activation (Enter/Space) fires the same handler as
  click, `aria-description` appears only when `audioAvailable` is false.

**Property-based tests** (fast-check, already a dependency, `>= 100` runs):

- `lib/sound/mapping.property.test.ts` implements Properties 1–6 above, each
  as its own `fc.assert(fc.property(...), { numRuns: 100 })` (or `fc.tuple`
  of two arbitraries for the pairwise monotonicity properties), using
  `fc.double({ noNaN: false })` so `NaN` and the infinities are included in
  the generated domain for Properties 1–2 and excluded (`noNaN: true`) for
  the pairwise properties that are specified over non-`NaN` inputs. Each test
  is tagged with a comment:
  `// Feature: seance-sound-design, Property N: <property text>`.
- `lib/sound/engine.property.test.ts` implements Property 7. A minimal fake
  `AudioContext`/`AudioNode`/`AudioParam`/`AudioBufferSourceNode` records
  `connect`/`disconnect`/`start`/`stop` calls and a virtual clock
  (`currentTime` advances only when the test advances it, paired with
  `vi.useFakeTimers()` for any `setTimeout`-driven scheduling inside the
  engine) so "let all voices end" is deterministic rather than
  time-dependent. `fc.commands` or a generated array of
  `{ kind: "hesitation" | "slide" | "chime" | "wordTick" | "creak" | "heartbeat" | "skip" | "cancel" | "swell" }`
  (length >= 200, containing at least one `"swell"`) drives the engine; after
  replaying the sequence and advancing the fake clock past every voice's
  release, the test asserts live node count, cap adherence recorded during
  replay, swell admission, release adherence after each `skip` or `cancel`, and
  the single noise-buffer creation. Minimum 100
  generated cases, tagged
  `// Feature: seance-sound-design, Property 7: <property text>`.

Both test files sit next to the modules they test, matching the existing
convention (`lib/board/driver.test.ts` next to `lib/board/driver.ts`).
