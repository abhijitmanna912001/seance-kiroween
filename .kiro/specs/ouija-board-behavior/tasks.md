# Implementation Plan: Ouija Board Behavior

> **Amended by `spirit-voices` (Group 2).** The board now spells one word and the spirit's paragraph is no longer shown anywhere. Everything about the Poetic_Reply, the Poetic_Reveal and the "The board spelled:" label is **superseded**, with the text kept for the record: Glossary terms Poetic_Reply, Apparition_Text, Poetic_Reveal, Reveal_Word, Reveal_Interval, Reveal_Duration; Requirement 3 (list sizes and categories, now 12 categories with 8+ entries); Requirement 6 (the server still sends `chunk` frames, the client ignores them); Requirements 8.8 to 8.10; Requirement 10; Requirements 11.3 to 11.5 (the label is now a visually hidden prefix, and the word is shown large in the log); Requirement 14.2; Requirement 16 (Skip now finishes only the board sequence). The `lib/board` reveal modules and their tests are kept but unused. The board answer, the sequence, the timing of the planchette, cancellation and reduced motion are **not** changed.

## Overview

Implementation is bottom-up in TypeScript. Pure modules and their fast-check property tests come first (answer, answer lists, timing, sequence, reveal, turn scope). Then come the stream protocol, session store and ask route, the live-exchange reducer and client stream handling, the new driver, and the UI components (OuijaBoard, Board, PoeticReveal, Skip, exchange-card label, live region). Cleanup and cancellation come last, followed by a final checkpoint. Each step builds on the previous ones and ends wired into the running app.

Constraints that apply to every task:

- Follow the steering files: Next.js App Router, React Compiler on (no `useMemo`, `useCallback` or `React.memo`), shadcn components from `components/ui`, theme tokens only (no hex colors), Server Components by default, Prettier style (no semicolons, double quotes, `@/` imports).
- Read the relevant guide in `node_modules/next/dist/docs/` before changing Next.js route or page code (see `AGENTS.md`).
- Do not edit `lib/sound/`, `.kiro/specs/seance-sound-design/` or `lib/board/layout.ts`. `lib/board/layout.test.ts` must keep passing.
- Property tests use Vitest with fast-check, at least 100 runs each, and carry a leading comment tag: `// Feature: ouija-board-behavior, Property N: <title>` and `// **Validates: Requirements ...**`.

## Tasks

- [x] 1. Answer selector and answer lists
  - [x] 1.1 Create `lib/board/answer-lists.ts`
    - Export `ANSWER_LISTS` keyed by spirit id (`morwenna`, `ambrose`, `lucinda` from `lib/spirits/catalog.ts`) and `AnswerCategory` (warning, place, time, person, generic)
    - At least 4 distinct entries per spirit and category, only A-Z and single spaces, 1-2 words, at most 12 characters, written in each spirit's voice, with at least one entry unique to each spirit
    - Type `AnswerCategory` here or in `answer.ts` without creating a circular import
    - _Requirements: 3.2, 3.3, 3.6_

  - [x] 1.2 Create `lib/board/answer.ts`
    - Implement `isYesNoQuestion` (whole-word, Unicode-aware, total), `normalizeQuestion`, `matchAnswerCategory` (ordered regex table, default `generic`), `selectBoardAnswer` (GOODBYE for closing, YES/NO by Answer_Hash parity, otherwise Word_Answer with no-repeat advance and wrap-around), `isValidBoardAnswer`, and the shared `BOARD_SPELLED_PREFIX = "The board spelled: "`
    - Reuse the exported `stableHash` from `lib/spirits/engine.ts` (FNV-1a) over `` `${spiritId}\u0000${normalized}\u0000${exchangeCount}` ``; no network, no env vars, no randomness
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 3.1, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.3, 12.1_

  - [x] 1.3 Write property test for yes/no detection
    - Create `lib/board/answer.yesno.property.test.ts`
    - **Property 1: Yes/no detection is total and word-boundary correct**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 17.1**

  - [x] 1.4 Write property test for answer shape
    - Create `lib/board/answer.shape.property.test.ts`
    - **Property 2: Answer_Selector output is always well-formed**
    - **Validates: Requirements 2.1, 3.1, 3.3, 17.2**

  - [x] 1.5 Write property test for determinism and normalization invariance
    - Create `lib/board/answer.determinism.property.test.ts`
    - **Property 3: Word_Answer determinism and normalization invariance (YES/NO and words)**
    - **Validates: Requirements 2.2, 2.3, 3.4, 3.5, 17.4**

  - [x] 1.6 Write property test for no consecutive repeated Word_Answers
    - Create `lib/board/answer.norepeat.property.test.ts`; simulate sessions with a hand-rolled fake-session reducer
    - **Property 4: No consecutive repeated Word_Answers across a session**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 17.3**

  - [x] 1.7 Write property test for the closing answer
    - Create `lib/board/answer.goodbye.property.test.ts`
    - **Property 5: Closing exchange always answers GOODBYE**
    - **Validates: Requirements 5.1, 5.3**

  - [x] 1.8 Write property test for Board_Answer validation
    - Create `lib/board/answer.validation.property.test.ts` against `isValidBoardAnswer`
    - **Property 8: Invalid Board_Frame answers are discarded safely**
    - **Validates: Requirements 6.5**

  - [ ]* 1.9 Write unit tests for answer and answer lists
    - Create `lib/board/answer.test.ts` (each auxiliary word, "island"/"dozen", empty, whitespace, punctuation, emoji, `normalizeQuestion` examples, generic fallback, wrap-around when the previous answer is the last list entry)
    - Create `lib/board/answer-lists.test.ts` (at least 4 entries per category, entry shape, per-spirit unique entry)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 3.2, 3.3, 3.6, 4.2_

- [x] 2. Board timing module
  - [x] 2.1 Replace `lib/board/timing.ts`
    - Export all constants from the design (`GLIDE_MS`, `DWELL_MS`, `WORD_PAUSE_MS`, hesitation bounds, minimums, `BOARD_ANSWER_MAX_MS`, `REDUCED_DWELL_MS`, `WORD_INTERVAL_MS`, `WORD_FADE_DURATION_MS`, `MAX_REVEAL_DURATION_MS`, `REDUCED_REVEAL_DURATION_MS`) and keep `BOARD_FADE_MS`, `DRIFT_OFF_MS` and `GOODBYE_HOLD_MS` with unchanged names and values
    - Implement `computeRevealTiming(wordCount, reducedMotion)` and `computeSequenceTiming(boardAnswer, { reducedMotion, hesitationMs })` with uniform scaling, floors, hesitation clamp and the 8000 ms cap
    - Remove the import from `lib/stream/pacing`. Keep the legacy reveal-derived exports (`REST_AFTER_MS`, `BOARD_REVEAL_DELAY_MS`, `PLANCHETTE_GLIDE_MS`, `LETTER_GLOW_DELAY_MS`, `LETTER_GLOW_MS`) only if the old driver and `ouija-board.tsx` still import them, with fixed literal values, and mark them for removal in task 16.3 so the project keeps compiling
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 8.13, 8.14, 8.15, 8.16, 8.17_

  - [x] 2.2 Write property test for reveal timing
    - Create `lib/board/timing.reveal.property.test.ts`
    - **Property 12: Reveal timing is always bounded and consistent with the formula**
    - **Validates: Requirements 8.8, 8.9, 8.10, 10.3, 10.4, 10.7, 17.8**

  - [x]* 2.3 Write unit tests for timing
    - Create `lib/board/timing.test.ts`: every fixed constant value and the worked `computeSequenceTiming` examples (4 letters nominal 7600 ms, 5 letters, 12 letters scaled, two words with 11 letters, reduced motion)
    - _Requirements: 8.2, 8.3, 8.4, 8.8, 8.9, 8.11, 8.12, 8.16_

- [x] 3. Planchette sequence builder
  - [x] 3.1 Create `lib/board/sequence.ts`
    - Export `PlanchetteEvent` and `buildSequence(boardAnswer, { reducedMotion, hesitationMs })`; use only `computeSequenceTiming` output for durations and offsets
    - Letters become `glide` + `dwell`, spaces become `wordPause`, `YES`/`NO`/`GOODBYE` become one target, `hesitate` first (omitted under reduced motion), `rest` last with `atMs === totalMs`
    - Resolve targets with `letterToPosition` from `lib/board/layout.ts` (read-only)
    - _Requirements: 7.1, 7.2, 7.3, 8.17, 9.1, 9.2, 9.3, 9.4_

  - [x] 3.2 Write property test for targets and the 8 s cap
    - Create `lib/board/sequence.targets.property.test.ts`: every non-space character of every `selectBoardAnswer` output has `letterToPosition(c).kind === "slot"`, and the total is at most 8000 ms with floors respected and no value above nominal, for both reduced-motion values
    - **Property 11: Board_Answer targets are defined and the sequence respects the 8 s cap**
    - **Validates: Requirements 7.1, 7.2, 7.3, 8.5, 8.6, 8.11, 8.12, 8.13, 8.14, 8.15, 8.16, 8.17, 17.6, 17.7**

  - [ ]* 3.3 Write unit tests for the sequence
    - Create `lib/board/sequence.test.ts`: single-target `YES`, `NO` and `GOODBYE` schedules, a two-word answer, reduced motion without `hesitate`
    - _Requirements: 7.3, 9.1, 9.3, 13.1_

- [x] 4. Poetic reveal helpers
  - [x] 4.1 Create `lib/board/reveal.ts`
    - Implement `splitRevealWords(text)` (maximal non-whitespace runs) and `wordStartOffsetMs(index, revealIntervalMs)`; keep the module pure and free of React and timers
    - _Requirements: 10.2, 10.3, 10.5, 10.9_

  - [ ]* 4.2 Write unit tests for reveal helpers
    - Create `lib/board/reveal.test.ts`: splitting with multiple spaces, newlines and empty text; offsets for index 0 and later indices
    - _Requirements: 10.2, 10.9_

- [x] 5. Turn cancellation scope
  - [x] 5.1 Create `lib/board/turn-scope.ts`
    - Implement `TurnScope` and `createTurnScope()` per the design: one `AbortController`, a timer-id set, `setTimeout` (no-op returning `-1` after cancel), `clearTimers`, `onSkip` with unsubscribe, idempotent `skip()` (clears timers, notifies listeners once, never aborts), idempotent `cancel()`, `cancelled`
    - _Requirements: 15.1, 15.2, 15.4, 15.9, 16.6, 16.7, 16.9_

  - [x]* 5.2 Write unit tests for the turn scope
    - Create `lib/board/turn-scope.test.ts` with fake timers: timers fire when not cancelled, `clearTimers`, `cancel` aborts the signal, double `cancel`, `setTimeout` after `cancel`, `skip` notifies once without aborting, `onSkip` unsubscribe
    - _Requirements: 15.1, 15.4, 15.9, 16.6, 16.7, 16.9_

- [x] 6. Checkpoint - Pure modules
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Stream frame protocol
  - [x] 7.1 Extend `lib/stream/frames.ts`
    - Add `BoardFrame { type: "board"; answer: string }` and include it in the `StreamFrame` union; leave `encodeFrame` and `decodeFrames` logic unchanged
    - _Requirements: 6.1_

  - [x] 7.2 Write property test for the frame codec round-trip
    - Extend `lib/stream/frames.roundtrip.test.ts` so the generator includes Board_Frames, chunk frames and done frames
    - **Property 6: Board_Frame round-trips through the Frame_Codec**
    - **Validates: Requirements 6.4, 17.5**

- [x] 8. Session types and store
  - [x] 8.1 Add `boardAnswer` to the session model
    - Add `boardAnswer?: string` to `Exchange` in `lib/session/types.ts`; add `boardAnswer: string` to `NewExchange` in `lib/session/store.ts` and copy it onto the created Exchange in `recordExchange`
    - Leave `MAX_EXCHANGES` eviction and every other field unchanged; update existing callers so the project still type-checks
    - _Requirements: 11.1, 11.2, 11.6_

  - [x] 8.2 Write property test for the store round-trip
    - Create `lib/session/store.boardanswer.property.test.ts`
    - **Property 15: Recording a Board_Answer round-trips through the Session_Store**
    - **Validates: Requirements 11.2, 11.6**

  - [ ]* 8.3 Write unit test for the 50-exchange cap
    - Create `lib/session/store.boardAnswer.test.ts`: fill to the cap, add one more, confirm the previous-answer lookup reflects the latest exchange
    - _Requirements: 4.6, 11.2_

- [x] 9. Ask route
  - [x] 9.1 Extend `app/api/ask/route.ts`
    - Read the relevant guide in `node_modules/next/dist/docs/` first
    - Compute the Board_Answer with `selectBoardAnswer` (previous answer from `session.exchanges.at(-1)?.boardAnswer ?? null`) and emit one `board` frame before the first reply chunk; on closing, emit a second `board` frame with `GOODBYE` (selector called with `isClosingExchange: true`) after the `done` frame and before the final segment's first chunk
    - Pass `boardAnswer` to `recordExchange`; keep the route independent of the active SpiritProvider and of env vars
    - _Requirements: 5.1, 6.2, 6.3, 11.2, 12.2, 12.3_

  - [x] 9.2 Write property test for one Board_Frame per segment
    - Create `app/api/ask/route.boardframe.property.test.ts`
    - **Property 7: Exactly one Board_Frame precedes the first chunk frame of each segment**
    - **Validates: Requirements 6.2, 6.3**

  - [x] 9.3 Write property test for provider independence
    - Create `app/api/ask/route.provider.property.test.ts`
    - **Property 17: Board_Answer computation is provider-independent**
    - **Validates: Requirements 12.2, 12.3**

  - [ ]* 9.4 Extend the ask route integration test
    - Assert a `board` frame is present with zero environment variables using the scripted provider
    - _Requirements: 12.3_

- [x] 10. Live exchange reducer and client stream handling
  - [x] 10.1 Extend `lib/stream/live-exchange.ts`
    - Add `boardAnswer: string | null` to `LiveExchange` and `finalBoardAnswer: string | null` to `StreamState` (next to `finalText`)
    - `"board"` action: accepted only while `phase === "streaming"`, with `reply === ""` and `boardAnswer === null`
    - `"final-board"` action, modelled on `"final-chunk"` (not gated on the live phase): accepted only when `finalText === ""`, `finalBoardAnswer === null` and the answer is exactly `GOODBYE`
    - The `"open"` action resets `finalBoardAnswer` to `null`
    - _Requirements: 6.5, 6.7, 10.10_

  - [x] 10.2 Write property test for stream failure without a done frame
    - Create `lib/stream/live-exchange.failstate.property.test.ts`
    - **Property 9: Stream completion without a done frame is always reported as failed**
    - **Validates: Requirements 6.6**

  - [x] 10.3 Write property test for late Board_Frames
    - Create `lib/stream/live-exchange.ignorelate.property.test.ts`
    - Cover both a reply-segment case (`boardAnswer` unchanged by a late `board` action) and a final-segment case (`finalBoardAnswer` unchanged by a late or non-`GOODBYE` `final-board` action)
    - **Property 10: A Board_Frame after the first chunk frame of the same segment is ignored**
    - **Validates: Requirements 6.7**

  - [x] 10.4 Wire the turn scope and `board` frame into the client
    - Add `turn` (a `TurnScope`) to `components/seance/seance-stream-context.tsx`
    - In `components/seance/seance-client.tsx` `ask()`: cancel the previous scope, reset to a clean state, create one scope per question, pass `scope.signal` to `fetch`, route `board` frames by the done boundary (a `board` frame before the `done` frame dispatches `"board"`; a `board` frame after a `done` frame with `closing: true` dispatches `"final-board"`; any other `board` frame is dropped; both routes require `isValidBoardAnswer`, and a discarded frame lets the reply reveal with no Planchette sequence), and treat `AbortError` or `scope.cancelled` as non-errors; replace the `abortRef` check with `scope.cancelled`
    - _Requirements: 6.5, 6.6, 6.7, 10.10, 10.12, 15.2, 15.3, 15.5_

- [x] 11. Board sequence driver
  - [x] 11.1 Replace `lib/board/driver.ts`
    - Implement `createBoardSequenceDriver(actuator)` with `play`, `settle`, `isFinished` and `onFinished`; `BoardActuator` keeps `moveTo`, `glow`, `driftOff` and gains optional duration arguments plus `hesitate(durationMs)`
    - Sample `hesitationMs` (0 under reduced motion), use `buildSequence`, and schedule every timer with `scope.setTimeout`; a new `play` cancels the running sequence and starts from the current position; `GOODBYE` calls `driftOff` after `GOODBYE_HOLD_MS`; `settle` makes one `moveTo(final, 0)` and one `glow`, fires `onFinished`, and drifts off immediately for `GOODBYE`
    - Remove the old reveal queue (`push`, `reset`, `dispose`); update `lib/board/driver.test.ts` so it covers the new API
    - _Requirements: 7.4, 9.1, 9.2, 9.3, 9.4, 9.5, 13.1, 13.2, 15.8, 16.2, 16.3, 16.8, 16.16_

  - [ ]* 11.2 Write driver event mapping tests
    - Update `lib/board/driver.test.ts` with a mock actuator: `hesitate`, `glide` to `moveTo` with duration, `dwell` to `glow` with duration, `wordPause` makes no call, `rest` triggers `onFinished`, then `driftOff` after `GOODBYE_HOLD_MS` for `GOODBYE`; `moveTo` is only called with Board_Answer-derived targets
    - _Requirements: 7.4, 9.1, 9.2, 9.3, 9.4_

- [x] 12. Checkpoint - Protocol, server and driver
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Board UI: PoeticReveal, OuijaBoard, Board and Skip
  - [x] 13.1 Create `components/seance/poetic-reveal.tsx`
    - Client component with props `text`, `complete`, `canStart`, `reducedMotion`, `scope`, `className`; reveal words via a `scope.setTimeout` chain started once when `canStart` is true and a complete word exists, using `computeRevealTiming` and `wordStartOffsetMs` only (never chunk arrival times); re-arm with a short poll when a scheduled word is not yet complete; each word is its own `<span>` with a fade (instant under reduced motion); on `scope.onSkip` set `revealAll` so every complete word, including later ones, shows at once without a fade
    - Use theme tokens only; no `useMemo`, `useCallback` or `React.memo`
    - _Requirements: 10.1, 10.2, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.13, 16.4, 16.5_

  - [x] 13.2 Write property test for reveal pacing independence
    - Create `components/seance/poetic-reveal.pacing.property.test.ts` with fake timers; random chunk partitions must give identical word start times and no character may appear before the board finishes
    - **Property 13: Poetic_Reveal pacing is independent of chunk arrival timing and never leaks early**
    - **Validates: Requirements 10.1, 10.2, 10.5, 10.6, 10.8, 10.9, 10.10, 10.13, 17.9**

  - [x] 13.3 Update `components/seance/ouija-board.tsx`
    - Replace `createBoardDriver` with `createBoardSequenceDriver`; take a `boardAnswer: string | null` prop and call `driver.play(boardAnswer, { reducedMotion, scope: turn })` when it changes to a non-null value; subscribe `driver.settle` to `scope.onSkip`
    - The actuator implements `moveTo(position, durationMs)`, `glow(key, durationMs)`, `driftOff()` and `hesitate(durationMs)`; use a static highlight for the glow under reduced motion
    - Keep the sound spec's calls intact (see Notes): `reportBoardEvent` in the `moveTo`, `glow` and `driftOff` callbacks and the `hesitate` method
    - Add the Skip entry points on the board surface while active: surface `onClick`, an Escape `keydown` handler, and a keyboard-reachable "Skip" `Button` from `components/ui` that renders only while active; all call `turn.skip()`
    - _Requirements: 2.5, 5.2, 7.4, 9.1, 9.5, 13.1, 13.2, 13.3, 14.3, 16.1, 16.10, 16.11, 16.12, 16.13_

  - [x] 13.4 Update `components/seance/board.tsx`
    - Add a `useBoardSequence`-style state (finished flag from the driver's `onFinished`, `active` flag) and pass `boardAnswer` and `active` to `OuijaBoard`
    - Replace the direct `ApparitionText` usage for the reply with `PoeticReveal`: `canStart` is true when the sequence finished or no valid Board_Frame was accepted, `complete` is true once the done frame was seen, `scope` is `turn` from the stream context
    - Keep the Exchange recorded immediately when `done` arrives early, while display stays gated; for a closing exchange, hold the final board answer and final text until the reply's Poetic_Reveal has finished or been skipped, then play the GOODBYE sequence, then reveal the final text
    - _Requirements: 10.1, 10.2, 10.6, 10.8, 10.10, 10.12, 10.13, 10.15, 16.3_

  - [x] 13.5 Write property test for Skip
    - Create `components/seance/board.skip.property.test.ts` with fake timers: no pre-Skip timer fires afterwards, the final state equals a natural finish, a second Skip changes nothing, the request is not aborted, at most one `moveTo` and one `glow` are reported, `GOODBYE` drifts off immediately
    - **Property 19: Skip finishes cleanly, once, and without aborting**
    - **Validates: Requirements 15.9, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.14, 16.15, 16.16, 17.11**

  - [ ]* 13.6 Write Skip wiring tests
    - Create `components/seance/ouija-board.test.tsx`: click, "Skip" button and Escape each call `turn.skip()` while active and do nothing when idle; the button is absent when idle and keyboard reachable when active; reduced motion uses the static highlight; after a Skip with a mock actuator, at most one `moveTo` (duration `0`) and one `glow` occur
    - _Requirements: 13.3, 16.1, 16.10, 16.11, 16.12, 16.13, 16.16_

- [x] 14. Exchange card label
  - [x] 14.1 Extend `components/seance/exchange-card.tsx` and `spirit-log-list.tsx`
    - Add optional `boardAnswer?: string | null` to `ExchangeCardProps` and render `BOARD_SPELLED_PREFIX` followed by the answer only when it is a non-empty string; pass `exchange.boardAnswer` through from `components/seance/spirit-log-list.tsx`; legacy exchanges render unchanged
    - Use theme tokens for the label color
    - _Requirements: 11.3, 11.4, 11.5_

  - [x] 14.2 Write property test for the label
    - Create `components/seance/exchange-card.label.property.test.ts`
    - **Property 16: The "board spelled" label renders for exactly the Exchanges that have one**
    - **Validates: Requirements 11.3, 11.4, 11.5**

  - [x]* 14.3 Extend the contrast test
    - Add the label's foreground and background token pairing to `lib/contrast.test.ts` (at least 4.5:1), following the file's pattern
    - _Requirements: 14.2_

- [x] 15. Accessibility live region
  - [x] 15.1 Add the Board_Answer to the live region in `components/seance/board.tsx`
    - Inside the existing `aria-live="polite"` container, insert a visible `<p>` with `` `${BOARD_SPELLED_PREFIX}${boardAnswer}` `` once the sequence is finished (after a natural finish or a Skip), before `PoeticReveal`
    - _Requirements: 14.1, 14.3, 16.3_

  - [x] 15.2 Write property test for the live region
    - Create `components/seance/board.liveregion.property.test.ts`
    - **Property 18: Finished Board_Answer is exposed to the accessible live region**
    - **Validates: Requirements 14.1**

  - [ ]* 15.3 Write keyboard reachability test
    - Using `@testing-library/user-event`, tab through the controls while a sequence runs and confirm they stay reachable and operable
    - _Requirements: 14.3, 16.12_

- [x] 16. Cleanup, cancellation and bfcache
  - [x] 16.1 Wire cancellation in `components/seance/seance-client.tsx`
    - Call `turn.cancel()` in the effect cleanup on unmount, and when the route becomes hidden (key one-shot client state on `useRouter().bfcacheId` as in the steering notes); on return show the recorded exchanges, do not resume a cancelled sequence, and accept a new question from a clean state
    - Ensure no component creates its own `AbortController` or calls `clearTimeout` directly
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8_

  - [x] 16.2 Write property test for cancellation
    - Create `components/seance/seance-client.cancellation.property.test.ts` with fake timers and `TurnScope`: random interleavings of start, submit, unmount and hide leave zero pending timers, no callback or state update after cancellation, and an aborted request
    - **Property 14: Cancellation leaves zero pending timers and performs no further effects**
    - **Validates: Requirements 9.5, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 17.10**

  - [x] 16.3 Remove legacy code
    - Delete the temporary legacy exports from `lib/board/timing.ts` (task 2.1), remove unused imports of `lib/stream/pacing` from board code, and delete dead code left from the old character-queue driver
    - Confirm `lib/board/layout.test.ts` is unchanged and passes, and that no file under `lib/sound/` changed
    - _Requirements: 7.4, 8.1, 8.7_

- [x] 17. Final checkpoint - Typecheck, lint and tests
  - Run `npm run typecheck`, `npm run lint` and `npx vitest --run`; fix any failures.
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Property test tasks for the design's correctness properties are required.
- Each task references requirement numbers for traceability and design property numbers for property tests.
- Both this spec and the sound spec (`.kiro/specs/seance-sound-design`) edit `components/seance/ouija-board.tsx`. Whichever lands second must keep the other's calls: keep the actuator's `moveTo`, `glow` and `driftOff` calls (each reported through `reportBoardEvent` for sound) and the `hesitate` method, which sound may ignore.
- Do not edit `lib/sound/`, the sound spec files, or `lib/board/layout.ts`. `BOARD_FADE_MS` keeps its name and value because the sound spec reads it.
- `lib/board/driver.ts` and `lib/board/timing.ts` are replaced in behavior. Legacy timing exports stay only until task 16.3 so every intermediate step compiles.
- Property and unit tests for components need a DOM test environment (jsdom or happy-dom) and `@testing-library`; add them as dev dependencies in the first component test task that needs them, and configure Vitest accordingly.
- This workflow only creates planning artifacts. To start work, open this file and click "Start task" next to a task.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "5.1", "7.1", "8.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.3", "3.1", "4.1", "5.2", "7.2", "8.2", "8.3"] },
    { "id": 2, "tasks": ["1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "3.2", "3.3", "4.2"] },
    { "id": 3, "tasks": ["6"] },
    { "id": 4, "tasks": ["9.1", "10.1", "11.1"] },
    { "id": 5, "tasks": ["9.2", "9.3", "9.4", "10.2", "10.3", "10.4", "11.2"] },
    { "id": 6, "tasks": ["12"] },
    { "id": 7, "tasks": ["13.1", "13.3", "14.1"] },
    { "id": 8, "tasks": ["13.2", "13.4", "14.2", "14.3"] },
    { "id": 9, "tasks": ["13.5", "13.6", "15.1"] },
    { "id": 10, "tasks": ["15.2", "15.3", "16.1"] },
    { "id": 11, "tasks": ["16.2", "16.3"] },
    { "id": 12, "tasks": ["17"] }
  ]
}
```
