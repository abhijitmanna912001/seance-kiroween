# Requirements Document

> **Superseded by `spirit-voices` (Requirement 9 and `design.md` section 2, Route A):** the poetic reply is no longer rendered, so `PoeticReveal` is gone and the word tick no longer plays. `playWordTick` and the `word` event stay in the engine and keep their tests, dormant. The dead-air duck is unaffected (it is keyed to hesitation voices from the board sequence). Items below that mention `PoeticReveal`, the Poetic_Reveal, `onWordRevealed` or the word tick are marked *superseded*.

> **Superseded by `spirit-voices` Group 5 (dread sound), for the closing swell and the drone:** the closing swell is gone. The engine has no `playSwell`; `playGoodbye` plays a tape stop on the drone (pitch falls to a quarter and fades over 2.5 s) and then one low toll, starting at the drift-off, and `closingFade` now only covers the silent close of a reloaded closed session. The ambient drone is no longer two sine oscillators at 55 and 55.7 Hz: it is two detuned triangle oscillators around 55 Hz plus a minor second that fades in with dread. Reason: the play-test found the sound not scary enough, and a rising swell fights a falling pitch. New layers (whispers, a riser with an impact, a wood creak) are specified in `spirit-voices` Requirements 25 to 35. Requirement and design text below that describes the swell or the old drone is kept as history. The heartbeat, veil creaks, event sounds, caps and limiter are unchanged.

## Introduction

Séance sound design adds an optional, fully synthesized soundscape to the existing Séance app (see `.kiro/specs/seance-haunted-app`). All sound is generated with the Web Audio API in a small client-only module. The feature ships no audio files and adds no dependencies. Sound is off by default and the app works the same without it.

For a first-time visitor (no stored preference), sound is off, the Sound_Toggle shows not pressed, nothing plays, and no audio resource is constructed or loaded until the visitor turns sound on. The Audio_Engine module is loaded lazily with a dynamic `import()`, only after the first turn-on or the first User_Gesture with a stored preference of "on".

The soundscape has two parts. An ambient layer (a low drone and filtered wind noise) follows Veil_Thickness and grows darker and closer as the veil thins. Event sounds respond to what the Board already does: the planchette's hesitation, its glide to each letter, the chime as it rests on a letter, the words of the poetic reply as they appear, veil crossings, the heartbeat near 0, and the closing message. Every event sound is a One_Shot_Voice with a bounded lifetime, and the number of simultaneous voices is capped so long sessions do not accumulate audio nodes.

The feature reuses the signals that already exist and changes none of the server-side contracts:

- `createBoardSequenceDriver` in `lib/board/driver.ts` plays a short board answer through the `BoardActuator`: `hesitate(durationMs)` before the first glide, then for each letter `moveTo(position, durationMs)` (the glide) followed by `glow(key, durationMs)` (the dwell), no call at all for a word pause, and `driftOff()` after a GOODBYE sequence. The sequence ends with a rest event that makes no actuator call: the planchette stays on its last letter and does not return to rest. The event schedule comes from `lib/board/sequence.ts`.
- `PoeticReveal` (`components/seance/poetic-reveal.tsx`) then reveals the poetic reply word by word, paced by `startRevealLoop` in `lib/board/reveal-schedule.ts`.
- `TurnScope` (`lib/board/turn-scope.ts`) owns every timer and the abort signal of one question. `skip()` clears the timers and notifies the skip listeners: the board settles with one `moveTo` of duration 0 and one `glow` (and a `driftOff` for GOODBYE), and the reveal shows every complete word at once. `cancel()` clears the timers and aborts `scope.signal`.
- `lib/board/atmosphere.ts` exposes `clampVeil`, `veilAtmosphere` and `boardPhase`, which maps session status and Veil_Thickness to `open`, `closing` or `closed`.
- `lib/board/timing.ts` holds every board timing constant (`GLIDE_MS` 900, `DWELL_MS` 700, `WORD_PAUSE_MS`, `HESITATION_MIN_MS` 600, `HESITATION_MAX_MS` 1200, `WORD_INTERVAL_MS`, `DRIFT_OFF_MS`, `GOODBYE_HOLD_MS`) and keeps `BOARD_FADE_MS` (3000).
- `useSeanceStream()` exposes `veilThickness`, `sessionStatus`, `reducedMotion` and `turn` (the current `TurnScope`, or null before the first question) to Seance_Screen components.

One question plays in this order: a short board answer (hesitate, then a glide and a dwell per letter with word pauses between words, then rest), then the poetic reply revealed word by word. The closing exchange plays the reply sequence, then the reply reveal, then a GOODBYE sequence followed by a drift-off, then the final text.

The stream protocol, the Session_Store and the API route handlers are not changed. The board and sequence modules (`driver.ts`, `sequence.ts`, `timing.ts`, `turn-scope.ts`, `reveal-schedule.ts`) are not changed either. Sound code learns about board events from the `BoardActuator` callbacks that `OuijaBoard` already implements, and about skip and cancel from the `TurnScope`. The only permitted addition outside the sound modules is a read-only, optional `onWordRevealed` callback on `PoeticReveal`, used for the optional word tick. *(Superseded: `PoeticReveal` was removed, so this callback no longer exists.)*

Assumption: browsers block audio before a gesture, so a stored preference of "on" is restored after load but starts no audio and shows the Sound_Toggle as not pressed until the first User_Gesture of any kind. That first gesture starts the audio and flips the Sound_Toggle to pressed. A reload therefore never shows the Sound_Toggle as "on" while the page is silent.

Assumption: the AudioContext is created and resumed synchronously inside the gesture handler, before the lazily loaded Audio_Engine module has arrived. The module then receives that AudioContext. This keeps the creation inside the gesture on browsers (notably Safari and iOS) that do not keep user activation across an asynchronous import.

## Glossary

- **Seance_App**: The Séance Next.js web application as a whole.
- **Veil_Screen**: The landing screen where the visitor picks a Spirit.
- **Seance_Screen**: The screen containing the Board, the question input, the Spirit_Log and the Veil_Meter.
- **Board**: The ouija-style surface on which the reply is revealed.
- **Veil_Thickness**: A number from 0 to 100 in normal use. 100 is a fully opaque veil and 0 is a fully thin veil. The sound mappings also accept out-of-range and non-finite values.
- **Final_Message**: The authored closing text of a Spirit, revealed on the Board when the session closes.
- **Board_Driver**: The module `lib/board/driver.ts`. Its `createBoardSequenceDriver` plays a Board_Sequence and calls the BoardActuator.
- **Board_Sequence**: The short board answer of one question: a hesitation, then a glide and a dwell per letter with word pauses between words, then rest. The planchette stays on its last letter.
- **Poetic_Reveal** *(superseded: no longer rendered)*: The word-by-word reveal of the reply text (and of the final text) by the `PoeticReveal` component.
- **Turn_Scope**: The `TurnScope` of one question. `skip()` finishes the Board_Sequence and the Poetic_Reveal at once. `cancel()` stops everything and aborts the scope's signal.
- **Board_Event**: One report from the board code to the sound code: hesitate, glide, glow, drift-off or word.
- **Sound_Provider**: The client React context provider that owns the Sound_Preference, the Audio_Active state, the page-level gesture listeners, the creation of the AudioContext and the lazy loading of the Audio_Engine.
- **Audio_Engine**: The client-only module, loaded lazily, that controls the AudioContext after creation and owns all synthesized nodes.
- **Sound_Toggle**: The visible button that turns sound on and off.
- **Sound_Preference**: The stored boolean choice "sound on" or "sound off". A stored "on" records the visitor's choice and does not by itself mean that audio is running.
- **Audio_Active**: A boolean state. It becomes true when a User_Gesture handler starts creating or resuming the AudioContext with the Sound_Preference on. It becomes false when the Sound_Preference becomes off, when creation or resume fails, when the AudioContext closes, or when the AudioContext leaves the "running" state for a reason the Audio_Engine did not request (such as the iOS "interrupted" state). A suspension that the Audio_Engine requests for a hidden document or for sound-off does not change Audio_Active until the Sound_Preference changes.
- **Audio_Available**: The state in which `AudioContext` exists in the browser and constructing it has not thrown an error.
- **User_Gesture**: One of: a click or keyboard activation of the Sound_Toggle; the selection of a Spirit; the first `pointerdown` or `keydown` event anywhere on the page. A `keydown` of a pure modifier key (Shift, Control, Alt, AltGraph, Meta, CapsLock, NumLock, ScrollLock, Fn, FnLock) is not a User_Gesture.
- **Gesture_Listeners**: The page-level one-shot `pointerdown` and `keydown` listeners that detect a User_Gesture while the Sound_Preference is on and Audio_Active is false.
- **Sound_Mapping**: The pure functions that convert Veil_Thickness into Drone_Gain, Wind_Filter_Frequency and Heartbeat_Rate.
- **Drone_Gain**: The gain, from 0 to 1, of the low drone oscillator layer.
- **Wind_Filter_Frequency**: The cutoff frequency in hertz of the low-pass filter applied to the wind noise.
- **Heartbeat_Rate**: The heartbeat speed in beats per minute. A value of 0 means no heartbeat.
- **HEARTBEAT_BPM_AT_ONSET**: The constant 60, the Heartbeat_Rate at the Heartbeat_Onset.
- **HEARTBEAT_BPM_MAX**: The constant 110, the Heartbeat_Rate at a Veil_Thickness of 0.
- **Heartbeat_Onset**: The Veil_Thickness at or below which Heartbeat_Rate is greater than 0, a constant of 20.
- **Closing_Fade**: The fade to silence that begins when the Board_Driver calls `driftOff`.
- **Master_Gain**: The final gain node that every sound passes through.
- **Master_Gain_Cap**: The maximum value Master_Gain may take, a constant defined in one place and no higher than 0.3.
- **Fade_Time**: The duration of a Master_Gain ramp, a constant defined in one place, between 200 ms and 1000 ms.
- **One_Shot_Voice**: A short-lived sound with its own sources and nodes: a hesitation creak, a slide, a chime, a word tick, a veil creak, one heartbeat beat, or the swell.
- **Event_Sound**: A One_Shot_Voice started by a Board_Event: a hesitation creak, a slide, a chime or a word tick. A veil creak is not an Event_Sound.
- **Event_Sound_Cap**: The maximum number of simultaneous Event_Sounds, a constant of 8.
- **Voice_Cap**: The maximum number of simultaneous One_Shot_Voices of all kinds, a constant of 12.
- **Ambient_Baseline**: The set of live connected nodes that belong to the Master_Gain, the drone, the wind and the heartbeat scheduler, with no One_Shot_Voice playing.
- **Reduced_Motion_Preference**: The user's `prefers-reduced-motion: reduce` setting.
- **Veil_Crossing**: A change of Veil_Thickness from a value above a threshold to a value at or below that threshold. The thresholds are 50 and 20.
- **Test_Suite**: The Vitest tests, including fast-check property-based tests, run with the `test` npm script.

## Requirements

### Requirement 1: Sound provider, preference and off-by-default

**User Story:** As a visitor, I want sound to be off until I ask for it and to remember my choice, so that the app never surprises me with noise or loads audio I did not want.

#### Acceptance Criteria

1. THE Sound_Provider SHALL expose the Sound_Preference, Audio_Active, the Audio_Available state and a function to change the Sound_Preference to descendant client components through a React context.
2. WHEN the Seance_App loads and no stored Sound_Preference exists, THE Sound_Provider SHALL set the Sound_Preference to off.
3. WHILE the Sound_Preference is off and the visitor has not turned sound on since the page loaded, THE Seance_App SHALL create no AudioContext, no noise buffer, no oscillator and no audio node, SHALL load no audio module through dynamic `import()`, and SHALL issue no network request for audio.
4. WHILE the Sound_Preference is off, THE Sound_Toggle SHALL show the not-pressed state and THE Seance_App SHALL play no sound.
5. WHEN the visitor first turns sound on, or the first User_Gesture occurs while the stored Sound_Preference is on, THE Sound_Provider SHALL load the Audio_Engine module with a dynamic `import()`, and THE Sound_Provider SHALL NOT load that module at any earlier time.
6. WHEN the visitor changes the Sound_Preference, THE Sound_Provider SHALL write the new value to localStorage inside a try/catch block.
7. WHEN the Seance_App loads and localStorage holds a stored Sound_Preference, THE Sound_Provider SHALL restore that value after hydration.
8. IF reading or writing localStorage throws an error, THEN THE Sound_Provider SHALL continue with the in-memory Sound_Preference and show no error to the visitor.
9. IF the stored Sound_Preference is not a recognized value, THEN THE Sound_Provider SHALL treat the Sound_Preference as off.
10. THE Seance_App SHALL mount the Sound_Provider in a location that persists across navigation between the Veil_Screen and the Seance_Screen.

### Requirement 2: AudioContext lifecycle and first gesture

**User Story:** As a visitor, I want audio to start on my first action when I have asked for sound, so that the browser's autoplay rules are respected and the toggle never claims sound is on while the page is silent.

#### Acceptance Criteria

1. THE Sound_Provider SHALL create or resume the AudioContext only synchronously inside the handling of a User_Gesture.
2. WHEN the visitor activates the Sound_Toggle while Audio_Active is false, THE Sound_Provider SHALL set the Sound_Preference to on, create or resume the AudioContext, set Audio_Active to true and start the ambient layer.
3. WHILE the stored Sound_Preference is on and no User_Gesture has occurred since the page loaded, THE Sound_Provider SHALL keep the AudioContext uncreated, Audio_Active false and the Sound_Toggle in its not-pressed state.
4. WHEN a User_Gesture other than an activation of the Sound_Toggle occurs while the Sound_Preference is on and Audio_Active is false, THE Sound_Provider SHALL create or resume the AudioContext, set Audio_Active to true and start the ambient layer, and THE Sound_Toggle SHALL change to the pressed state.
5. WHEN the visitor selects a Spirit on the Veil_Screen while the Sound_Preference is on and Audio_Active is false, THE Sound_Provider SHALL handle the selection as a User_Gesture under Criterion 2.4.
6. WHEN the visitor activates the Sound_Toggle with a click, the Enter key or the Space key, THE Sound_Provider SHALL perform exactly one toggle action, and THE Gesture_Listeners SHALL ignore every `pointerdown` and `keydown` event whose target is the Sound_Toggle or one of its descendants.
7. WHEN the Gesture_Listeners receive a `keydown` of a pure modifier key, THE Gesture_Listeners SHALL ignore that event and remain attached.
8. WHEN the first qualifying User_Gesture has been handled, THE Sound_Provider SHALL remove the Gesture_Listeners.
9. WHILE the Sound_Preference is on and Audio_Active is false, THE Sound_Provider SHALL keep the Gesture_Listeners attached, and WHEN the Sound_Preference becomes off or the Sound_Provider unmounts, THE Sound_Provider SHALL remove them.
10. IF the AudioContext resume attempt is rejected after a User_Gesture, THEN THE Sound_Provider SHALL set Audio_Active to false, re-attach the Gesture_Listeners so that the next User_Gesture retries, and keep the app interactive.
11. WHEN the Sound_Provider unmounts, THE Audio_Engine SHALL stop all sources, disconnect all nodes, clear all timers and close the AudioContext.

### Requirement 3: Sound toggle control

**User Story:** As a visitor, I want a clear control that shows the real sound state, so that I can choose at any time and trust what it shows.

#### Acceptance Criteria

1. THE Veil_Screen SHALL display the Sound_Toggle.
2. THE Seance_Screen SHALL display the Sound_Toggle.
3. THE Sound_Toggle SHALL be reachable and operable with the keyboard alone, using the Enter and Space keys.
4. THE Sound_Toggle SHALL expose an accessible name that describes its purpose and an `aria-pressed` value that equals Audio_Active.
5. THE Sound_Toggle SHALL show a visible focus indicator that meets WCAG AA contrast.
6. THE Sound_Toggle SHALL use the existing shadcn Button component, Phosphor icons and theme tokens from `app/globals.css`, with no hard-coded color values.
7. WHEN Audio_Active changes, THE Sound_Toggle SHALL update its icon and `aria-pressed` value within the same render.
8. WHILE Audio_Active is false and the stored Sound_Preference is on, WHEN the visitor activates the Sound_Toggle, THE Sound_Provider SHALL treat the activation as turning sound on.
9. IF Audio_Available is false, THEN THE Sound_Toggle SHALL remain visible and keyboard operable and SHALL expose an accessible description stating that sound is unavailable.

### Requirement 4: Ambient layer

**User Story:** As a visitor, I want the background sound to grow darker and closer as the veil thins, so that the mood follows the story.

#### Acceptance Criteria

1. WHILE Audio_Active is true, THE Audio_Engine SHALL play a low drone built from oscillators and a filtered wind noise built from the shared noise buffer.
2. WHEN Veil_Thickness changes, THE Audio_Engine SHALL set the Drone_Gain and the Wind_Filter_Frequency from the Sound_Mapping for the new value, using a parameter ramp of at least 100 ms.
3. THE Sound_Mapping SHALL return a Drone_Gain that does not decrease as Veil_Thickness decreases.
4. THE Sound_Mapping SHALL return a Wind_Filter_Frequency that does not increase as Veil_Thickness decreases.
5. THE Sound_Mapping SHALL return a Drone_Gain from 0 to 1 inclusive and a Wind_Filter_Frequency from 100 Hz to 8000 Hz inclusive for every numeric input.
6. WHEN the Seance_Screen is displayed with a Veil_Thickness restored from the session, THE Audio_Engine SHALL start the ambient layer at the level mapped from that Veil_Thickness.
7. WHEN the visitor returns to the Veil_Screen, THE Audio_Engine SHALL ramp the ambient layer to the level mapped from a Veil_Thickness of 100.

### Requirement 5: Board answer and reveal sounds

**User Story:** As a visitor, I want to hear the planchette hesitate, slide and settle on each letter, and the reply appear word by word, so that the Board feels physical.

#### Acceptance Criteria

1. WHEN the Board_Driver calls `hesitate(durationMs)` on the BoardActuator with `durationMs` greater than 0, THE Audio_Engine SHALL play one hesitation creak, audible on small speakers, whose length equals `durationMs` and is at most `HESITATION_MAX_MS` (1200 ms).
2. WHEN the Board_Driver calls `moveTo(position, durationMs)` with `durationMs` greater than 0, THE Audio_Engine SHALL play one slide, audible on small speakers, whose length equals `durationMs` and is at most `GLIDE_MS` (900 ms).
3. WHEN `moveTo` is called with a `durationMs` of 0 or without one (the settle after a Skip, or any move under reduced motion), THE Audio_Engine SHALL play no slide.
4. WHEN the Board_Driver calls `glow(key, durationMs)`, THE Audio_Engine SHALL play one chime, audible on small speakers, whose length equals `durationMs`, at least 20 ms and at most `DWELL_MS` (700 ms), and `DWELL_MS` when `durationMs` is omitted.
5. THE Seance_App SHALL report no Board_Event for a word pause and none for the rest event that ends a Board_Sequence, so those play no sound.
6. *(Superseded by `spirit-voices`: no reveal loop runs, so no word tick plays. The engine capability and its tests remain.)* WHERE the optional word tick is implemented, WHEN the Poetic_Reveal shows a word through its reveal loop, THE Audio_Engine SHALL play one word tick of 60 ms or less, and SHALL skip a word tick that would start less than `WORD_TICK_MIN_GAP_MS` (80 ms) after the previous one. Words shown at once by a Skip, or by a reveal mounted after a Skip, SHALL play no word tick.
7. THE Audio_Engine SHALL set the peak gain of each word tick below the peak gain of each chime, and the peak gain of each chime below the peak gain of each slide and each hesitation creak.
8. WHILE the number of playing Event_Sounds is equal to or greater than the Event_Sound_Cap, THE Audio_Engine SHALL skip new Event_Sounds until the number falls below the Event_Sound_Cap.
9. WHEN the Seance_Screen shows stored text with no Turn_Scope (a reloaded session), THE Seance_App SHALL report no Board_Event, so no Event_Sound plays.
10. WHEN the board code reports a Board_Event, THE Seance_App SHALL leave the Board_Driver's schedule, the Turn_Scope behavior, the Poetic_Reveal pacing and the BoardActuator calls unchanged, and an error thrown inside the sound code SHALL NOT reach the Board.

### Requirement 6: Veil crossings and heartbeat

**User Story:** As a visitor, I want the thinning veil to creak and a heartbeat to rise near the end, so that I feel the danger building.

#### Acceptance Criteria

1. WHEN a Veil_Crossing of the threshold 50 occurs after a reply, THE Audio_Engine SHALL play one creak, audible on small speakers.
2. WHEN a Veil_Crossing of the threshold 20 occurs after a reply, THE Audio_Engine SHALL play one creak, audible on small speakers.
3. IF one Veil_Thickness change crosses both thresholds, THEN THE Audio_Engine SHALL play the creaks one after the other with at least 500 ms between their start times.
4. WHEN Veil_Thickness rises or is restored from the session, THE Audio_Engine SHALL play no creak.
5. WHILE Veil_Thickness is at or below the Heartbeat_Onset, Audio_Active is true and the Closing_Fade has not begun, THE Audio_Engine SHALL play a heartbeat at the Heartbeat_Rate mapped from the current Veil_Thickness.
6. THE Sound_Mapping SHALL return a Heartbeat_Rate of 0 for every Veil_Thickness above the Heartbeat_Onset.
7. THE Sound_Mapping SHALL return a Heartbeat_Rate that does not decrease as Veil_Thickness decreases, that equals HEARTBEAT_BPM_AT_ONSET at the Heartbeat_Onset, that equals HEARTBEAT_BPM_MAX at a Veil_Thickness of 0, and that is from 0 to HEARTBEAT_BPM_MAX inclusive for every numeric input.
8. WHEN the Board_Driver calls `driftOff` on the BoardActuator or Audio_Active becomes false, THE Audio_Engine SHALL stop the heartbeat, and WHEN Veil_Thickness reaches 0 before then, THE Audio_Engine SHALL keep playing the heartbeat at the Heartbeat_Rate mapped for a Veil_Thickness of 0.
9. WHEN Veil_Thickness rises above the Heartbeat_Onset, THE Audio_Engine SHALL stop the heartbeat.

> **Superseded (swell):** see the note at the top. The closing is now a tape stop and a toll at the drift-off (`spirit-voices` Requirement 31). Criteria 7.1 and 7.7 about the swell no longer hold.

### Requirement 7: Closing sound

**User Story:** As a visitor, I want the closing message to end with a swell and a fade, so that the séance ends with weight.

#### Acceptance Criteria

1. WHEN `boardPhase` becomes `closing` for the first time in a session while the visitor is on the Seance_Screen, THE Audio_Engine SHALL start a swell that rises over 2 to 4 seconds and is audible on small speakers.
2. WHEN the Board_Driver calls `driftOff` on the BoardActuator, THE Audio_Engine SHALL fade the swell, the heartbeat and the ambient layer to silence over the `BOARD_FADE_MS` duration from `lib/board/timing.ts`.
3. WHEN the Seance_Screen loads a session whose status is already `closed`, THE Audio_Engine SHALL play no swell and no heartbeat and SHALL keep the ambient layer silent.
4. WHEN the visitor chooses "Begin a new séance", THE Audio_Engine SHALL restore the ambient layer to the level mapped from a Veil_Thickness of 100 after the Veil_Screen displays.
5. WHEN the closing exchange plays, THE Audio_Engine SHALL sound the GOODBYE sequence like any other Board_Sequence (its slide and chime are Event_Sounds), and the Closing_Fade SHALL begin at the `driftOff` call, which comes after the reply sequence, the reply reveal and the GOODBYE sequence.
6. WHEN the Closing_Fade has begun, THE Seance_App SHALL report no Event_Sound request for the rest of that turn, including the reveal of the final text.
7. THE swell SHALL contain a rising mid-band layer between about 200 Hz and 1200 Hz in addition to its bass part, so it is audible on small speakers (Requirement 15).

### Requirement 15: Audibility on small speakers
**User Story:** As a visitor listening on laptop speakers or a phone, I want every sound to be audible, so that the board is not silent for me.
#### Acceptance Criteria
1. THE Audio_Engine SHALL give every voice (hesitation creak, veil creak, slide, chime, heartbeat beat and swell) fundamental energy above 120 Hz, so that no voice relies on sub-bass alone.
2. THE hesitation creak and the veil creak SHALL have a fundamental from 140 Hz to 220 Hz and upper harmonics (a low-pass-filtered sawtooth cut off from 900 Hz to 1400 Hz and some band-passed noise).
3. THE slide SHALL sweep band-passed noise from 300 Hz to 1800 Hz, and the chime SHALL use two partials near 880 Hz and 1320 Hz with a soft decay.
4. EACH heartbeat beat SHALL add a click of 40 ms or less between 700 Hz and 1200 Hz to its low thump.
5. THE peak gains before Master_Gain SHALL be about 0.45 for the slide, 0.4 for each creak, 0.35 for the chime and 0.5 for the beat, and the order of Requirement 5.7 SHALL hold (word tick below chime, chime below slide and each creak).
6. THE Master_Gain cap SHALL stay at 0.3, the Event_Sound_Cap and Voice_Cap SHALL be unchanged, and the master bus SHALL end in a limiter, because the declared peaks that can sound together (3.5) times the cap exceed 1.0.

### Requirement 8: Master gain, fades and teardown

**User Story:** As a visitor, I want sound to start and stop smoothly and quietly, so that I never hear clicks, pops or sudden loudness.

#### Acceptance Criteria

1. THE Audio_Engine SHALL route every sound through the Master_Gain and SHALL never set the Master_Gain above the Master_Gain_Cap.
2. WHEN sound is turned on, THE Audio_Engine SHALL ramp Master_Gain from 0 to the Master_Gain_Cap over the Fade_Time.
3. WHEN sound is turned off, THE Audio_Engine SHALL ramp Master_Gain to 0 over the Fade_Time and suspend the AudioContext after the ramp ends.
4. WHEN a route change begins, THE Audio_Engine SHALL ramp Master_Gain to 0 over the Fade_Time, and SHALL ramp it back to the Master_Gain_Cap when the new route is displayed.
5. WHEN the document becomes hidden, THE Audio_Engine SHALL ramp Master_Gain to 0 over the Fade_Time and suspend the AudioContext after the ramp ends.
6. WHEN the document becomes visible while Audio_Active is true, THE Audio_Engine SHALL resume the AudioContext and ramp Master_Gain to the Master_Gain_Cap over the Fade_Time.
7. THE Audio_Engine SHALL start and end every oscillator, noise source and event sound with a gain envelope whose attack and release are each at least 5 ms.
8. WHEN the Sound_Provider unmounts, THE Audio_Engine SHALL ramp Master_Gain to 0 before it stops sources and closes the AudioContext.

### Requirement 9: Voice lifecycle and resource limits

**User Story:** As a visitor in a long session, I want sound to keep working without slowing the page, so that the séance stays smooth however many replies I request.

#### Acceptance Criteria

1. WHEN a One_Shot_Voice finishes, THE Audio_Engine SHALL stop its sources, disconnect all of its nodes and clear all timers associated with it, using the `ended` event of its source or a scheduled stop followed by a disconnect.
2. THE Audio_Engine SHALL schedule the stop time of every One_Shot_Voice source no later than the end of that voice's release envelope.
3. THE Audio_Engine SHALL create one noise buffer per AudioContext and SHALL reuse that buffer for the wind and for every noise-based One_Shot_Voice.
4. WHILE the number of live One_Shot_Voices equals the Voice_Cap, WHEN a new Event_Sound is requested, THE Audio_Engine SHALL drop the new Event_Sound.
5. WHILE the number of live One_Shot_Voices equals the Voice_Cap, WHEN a new creak or heartbeat beat is requested, THE Audio_Engine SHALL release the most recently started live Event_Sound and start the new voice, and IF no live Event_Sound exists, THEN THE Audio_Engine SHALL drop the new heartbeat beat and SHALL release the most recently started live heartbeat beat to admit a new creak.
6. WHEN the swell is requested, THE Audio_Engine SHALL start the swell and, WHILE the number of live One_Shot_Voices equals the Voice_Cap, SHALL first release one live voice in this order of preference: the most recently started Event_Sound, then the most recently started heartbeat beat, then the most recently started creak.
7. WHEN the Sound_Preference becomes off, the Closing_Fade completes or the Sound_Provider unmounts, THE Audio_Engine SHALL stop and disconnect every live One_Shot_Voice and clear every voice timer.
8. THE Test_Suite SHALL include a fast-check property test with a fake AudioContext, of at least 100 generated cases, that issues at least 200 mixed events (hesitation creaks, slides, chimes, word ticks, veil creaks, heartbeat beats, skip and cancel releases, and one swell), lets all voices end, and verifies that the count of live connected nodes equals the Ambient_Baseline, that the number of live One_Shot_Voices never exceeded the Voice_Cap, that the swell was never dropped, that no Event_Sound started before a release was still live after that release's fade, and that exactly one noise buffer was created.

### Requirement 10: Safari and iOS audio behavior

**User Story:** As a visitor on Safari or iOS, I want sound to start reliably and fail quietly, so that platform audio rules never break the séance.

#### Acceptance Criteria

1. THE Sound_Provider SHALL construct the AudioContext with the standard `AudioContext` constructor only, with no `webkitAudioContext` fallback, because the supported Safari versions provide the unprefixed constructor.
2. THE Sound_Provider SHALL construct the AudioContext and call `resume()` on it synchronously inside the User_Gesture handler, before any `await` or dynamic `import()` completes.
3. WHEN the AudioContext state becomes "suspended" or "interrupted" without a request from the Audio_Engine, THE Sound_Provider SHALL set Audio_Active to false and re-attach the Gesture_Listeners, and WHEN the next User_Gesture occurs while the Sound_Preference is on, THE Sound_Provider SHALL attempt `resume()` again.
4. WHEN the AudioContext state returns to "running" without a request from the Sound_Provider while the Sound_Preference is on, THE Sound_Provider SHALL set Audio_Active to true and THE Audio_Engine SHALL ramp Master_Gain to the Master_Gain_Cap over the Fade_Time.
5. IF constructing or resuming the AudioContext fails, THEN THE Sound_Provider SHALL show no error to the visitor, keep the app fully usable and retry on the next User_Gesture.
6. IF the dynamic `import()` of the Audio_Engine module fails, THEN THE Sound_Provider SHALL set Audio_Active to false, show no error to the visitor and retry the import on the next User_Gesture.

### Requirement 11: Graceful degradation

**User Story:** As a visitor on any browser, I want the app to work fully without sound, so that missing audio support never blocks the séance.

#### Acceptance Criteria

1. WHILE the Sound_Preference is off, THE Seance_App SHALL create no new AudioContext.
2. IF `AudioContext` is undefined in the browser, THEN THE Sound_Provider SHALL set Audio_Available to false and make every sound call a no-op.
3. IF constructing the AudioContext or creating any audio node throws an error, THEN THE Audio_Engine SHALL catch the error, set Audio_Available to false and leave the Board, the stream and the navigation working.
4. THE Seance_App SHALL render the Sound_Provider and its consumers without error during server-side rendering and with no environment variables set.
5. THE Seance_App SHALL leave the stream protocol, the Session_Store and the API route handlers unchanged.

### Requirement 12: Reduced motion

**User Story:** As a visitor who prefers reduced motion, I want sound to behave as I chose, so that a motion setting does not silently remove a feature I turned on.

#### Acceptance Criteria

1. WHILE the Reduced_Motion_Preference is active, THE Audio_Engine SHALL play sound according to the Sound_Preference with no sound muted because of the Reduced_Motion_Preference. Under reduced motion the Board_Driver reports glides and hesitations of 0 ms (or none), which play no slide or hesitation creak because the planchette does not move, and it still reports each dwell, so every chime plays.
2. WHILE the Reduced_Motion_Preference is active, THE Sound_Toggle SHALL stay visible on the Veil_Screen and the Seance_Screen.

### Requirement 13: Veil-to-sound mapping correctness

**User Story:** As a developer, I want the Sound_Mapping to be total, bounded and monotonic, so that no veil value can produce broken audio parameters.

#### Acceptance Criteria

1. THE Sound_Mapping SHALL be implemented as pure functions in a module that has no dependency on the DOM or the Web Audio API.
2. FOR ALL numeric inputs including negative values, values above 100, `Infinity` and `-Infinity`, THE Sound_Mapping SHALL return finite numbers for Drone_Gain, Wind_Filter_Frequency and Heartbeat_Rate.
3. IF the input is `NaN`, THEN THE Sound_Mapping SHALL return the values it returns for a Veil_Thickness of 100.
4. FOR ALL numeric inputs, THE Sound_Mapping SHALL return Drone_Gain, Wind_Filter_Frequency and Heartbeat_Rate within the bounds stated in Requirements 4.5 and 6.7.
5. FOR ALL pairs of non-NaN numeric inputs a and b where a is less than or equal to b, THE Sound_Mapping SHALL return a Drone_Gain for a that is greater than or equal to the Drone_Gain for b.
6. FOR ALL pairs of non-NaN numeric inputs a and b where a is less than or equal to b, THE Sound_Mapping SHALL return a Wind_Filter_Frequency for a that is less than or equal to the Wind_Filter_Frequency for b.
7. FOR ALL pairs of non-NaN numeric inputs a and b where a is less than or equal to b, THE Sound_Mapping SHALL return a Heartbeat_Rate for a that is greater than or equal to the Heartbeat_Rate for b.
8. FOR ALL numeric inputs, THE Sound_Mapping SHALL return the same values for an input as for the value `clampVeil` returns for that input, except for `NaN`.
9. THE Sound_Mapping SHALL return a Heartbeat_Rate of 0 for a Veil_Thickness above 20, HEARTBEAT_BPM_AT_ONSET for a Veil_Thickness of 20, HEARTBEAT_BPM_MAX for a Veil_Thickness of 0, and a value that varies linearly with Veil_Thickness between those two points, with HEARTBEAT_BPM_AT_ONSET and HEARTBEAT_BPM_MAX defined in one place.
10. THE Test_Suite SHALL verify Criteria 13.2 and 13.4 through 13.8 as fast-check properties of at least 100 generated cases each, and SHALL verify Criteria 13.3 and 13.9 with unit tests.

### Requirement 14: Skip and cancel

**User Story:** As a visitor who skips or leaves a question, I want the board sounds to stop with the board, so that no letter chimes keep ringing after the planchette has jumped to its final place.

#### Acceptance Criteria

1. WHEN `skip()` takes effect on the current Turn_Scope, THE Audio_Engine SHALL release every live Event_Sound with a fade of `SKIP_FADE_MS` (150 ms).
2. WHILE the current Turn_Scope has been skipped, THE Seance_App SHALL report no Event_Sound request, so the settle calls (one `moveTo` of duration 0 and one `glow`), a GOODBYE sequence played after a Skip, and the instant reveal of the remaining words play nothing.
3. WHEN `skip()` finishes a GOODBYE sequence and the Board_Driver calls `driftOff`, THE Audio_Engine SHALL still begin the Closing_Fade under Requirement 7.2, because the Closing_Fade is a fade and not an Event_Sound.
4. WHEN `cancel()` is called on the current Turn_Scope, THE Audio_Engine SHALL release every live Event_Sound within `CANCEL_RELEASE_MS` (30 ms), and THE Seance_App SHALL report no Event_Sound request for that Turn_Scope afterwards.
5. WHEN a skip or a cancel releases an Event_Sound, THE Audio_Engine SHALL stop its sources, disconnect its nodes and clear its timers as in Requirement 9.1, using a release envelope of at least 5 ms.
6. WHEN a skip or a cancel occurs, THE Audio_Engine SHALL leave the ambient layer, the heartbeat, the veil creaks and the swell unchanged, since they follow the Veil_Thickness and the closing rules and not the Turn_Scope.
7. WHEN a skip or a cancel occurs more than once, or a cancel follows a skip, or no Event_Sound is live, THE Audio_Engine SHALL do nothing further and raise no error.

### Requirement 16: Room reverb
**User Story:** As a visitor, I want the event sounds to sound as if they happen in a large empty room, so that the board feels haunted and not like a UI.
#### Acceptance Criteria
1. THE Audio_Engine SHALL generate one stereo impulse response in code, from decaying noise of about 2.5 seconds and from no audio file, and SHALL use it in one ConvolverNode.
2. THE Audio_Engine SHALL send each Event_Sound (hesitation creak, slide, chime and word tick) to the ConvolverNode through a wet send whose gain is greater than 0 and at most 0.35, and SHALL send no veil creak, heartbeat beat, swell or ambient layer to it.
3. THE dry and wet balance SHALL be set by named constants, the dry path being the voice itself at unity gain.
4. THE reverb SHALL NOT change the Master_Gain cap, the Event_Sound_Cap or the Voice_Cap, and the impulse response SHALL be built with the engine's injected random generator, so a seeded generator gives the same response.
### Requirement 17: Planchette scrape
**User Story:** As a visitor, I want the planchette to scrape across the board, so that the slide sounds like friction and not a sweep.
#### Acceptance Criteria
1. THE slide SHALL be band-passed noise whose amplitude jumps irregularly between low "stick" levels (0.1 to 0.35) and high "slip" levels (0.65 to 1) in segments of 25 to 90 ms.
2. THE centre frequency of the slide's band-pass SHALL follow the planchette speed, from 300 Hz at rest to 1800 Hz at 0.1 board units per millisecond, along a bell-shaped speed profile over the glide with the mean speed given by the distance divided by `durationMs`, and SHALL use a default speed when the distance is unknown.
3. THE slide SHALL keep a peak gain of 0.45 before Master_Gain at most, and its length SHALL equal `durationMs` (at most `GLIDE_MS`).
4. THE stick-slip schedule SHALL come from a pure function of the duration, the speed and a random generator, so a seeded generator gives the same schedule.
### Requirement 18: Slide stereo position
**User Story:** As a visitor with earphones, I want the scrape to move with the planchette, so that I hear where it is.
#### Acceptance Criteria
1. THE Audio_Engine SHALL play each slide through a stereo panner set from the planchette x position, from -0.8 at the left edge of the board to 0.8 at the right edge, clamped for positions outside the board, clamped also for infinities, with 0 for no position or NaN.
2. WHEN the Board_Driver calls `moveTo(position, durationMs)`, THE Seance_App SHALL report the target x position and the distance from the current position with the glide Board_Event, and SHALL leave the schedule and the actuator calls unchanged.
### Requirement 19: Dead air
**User Story:** As a visitor, I want the room to go quiet while the planchette hesitates, so that the hesitation feels tense.
#### Acceptance Criteria
1. WHILE a hesitation creak plays, THE Audio_Engine SHALL duck the drone and the wind to 10% of their level over 150 ms, through one shared gain after them, so the veil mapping of those layers is unchanged.
2. WHEN the hesitation ends, THE Audio_Engine SHALL restore the drone and the wind over 400 ms, and WHEN several hesitations overlap, only after the last one ends.
3. WHEN a skip or a cancel releases the Event_Sounds, THE Audio_Engine SHALL restore the drone and the wind at once, with only a click-free ramp of 5 ms.
4. A slide, a chime and a word tick SHALL NOT duck the ambient layer.

## Out of Scope

- Recorded audio files and music.
- Volume sliders or per-layer controls.
- New dependencies.
- A `webkitAudioContext` fallback for unsupported, older Safari versions.
- Changes to the stream protocol, the Session_Store or the API route handlers.
- Changes to the behavior of `lib/board/driver.ts`, `sequence.ts`, `timing.ts`, `turn-scope.ts` or `reveal-schedule.ts`.
- Different pitches or timbres per letter.
