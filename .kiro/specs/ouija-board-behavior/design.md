# Design Document

> **Amended by `spirit-voices` (Group 2).** The board now spells one word and the spirit's paragraph is no longer shown anywhere. Everything about the Poetic_Reply, the Poetic_Reveal and the "The board spelled:" label is **superseded**, with the text kept for the record: Glossary terms Poetic_Reply, Apparition_Text, Poetic_Reveal, Reveal_Word, Reveal_Interval, Reveal_Duration; Requirement 3 (list sizes and categories, now 12 categories with 8+ entries); Requirement 6 (the server still sends `chunk` frames, the client ignores them); Requirements 8.8 to 8.10; Requirement 10; Requirements 11.3 to 11.5 (the label is now a visually hidden prefix, and the word is shown large in the log); Requirement 14.2; Requirement 16 (Skip now finishes only the board sequence). The `lib/board` reveal modules and their tests are kept but unused. The board answer, the sequence, the timing of the planchette, cancellation and reduced motion are **not** changed.

## Overview

The board currently spells the poetic reply itself, one character per server
chunk, at a pace driven by `REVEAL_DELAY_MS`. This feature splits every
spirit turn into two layers:

1. **Board_Answer** — a short, deterministic answer (`YES`, `NO`,
   `GOODBYE`, or a 1-2 word `Word_Answer`) that the Planchette spells slowly
   and dramatically, arriving as its own `board` frame before any reply
   text.
2. **Poetic_Reveal** — the existing Poetic_Reply, now displayed client-side
   word by word with a fade, at a pace the client alone controls. The
   server's chunking and pacing become invisible to the user; they only
   determine when text is *available* to reveal, not *when* it is shown.

The two layers are sequential: the Planchette finishes the Board_Answer,
then the Poetic_Reveal begins. Both are independently cancellable so a new
question or navigating away leaves nothing running.

This also means `lib/board/driver.ts` (which today spells the reply
character by character) and `lib/board/timing.ts` (which today derives
every constant from `REVEAL_DELAY_MS`) are being replaced in behavior, not
patched. The new driver spells only the Board_Answer. The new timing module
no longer imports from `lib/stream/pacing`.

## Architecture

```mermaid
sequenceDiagram
    participant UI as Seance UI (client)
    participant Route as app/api/ask/route.ts
    participant Selector as Answer_Selector (lib/board/answer.ts)
    participant Provider as SpiritProvider

    UI->>Route: POST /api/ask { question }
    Route->>Selector: selectBoardAnswer(spirit, question, session)
    Selector-->>Route: Board_Answer
    Route->>UI: board frame { answer }
    Route->>Provider: reply(spirit, question, session)
    loop chunks
        Provider-->>Route: text piece
        Route->>UI: chunk frame { segment: "reply", chunk }
    end
    Route->>Route: sessionStore.recordExchange(... boardAnswer)
    Route->>UI: done frame

    Note over UI: Board_Frame starts the Planchette sequence.<br/>Chunk frames are buffered, not shown.
    UI->>UI: Planchette hesitates, glides, dwells (Board_Timing)
    Note over UI: Sequence finishes
    UI->>UI: Poetic_Reveal starts: reveal buffered words,<br/>one per Reveal_Interval, independent of chunk arrival
```

Layering:

- **`lib/board/answer.ts`** (new) — pure `Answer_Selector`:
  `isYesNoQuestion`, `selectBoardAnswer`, the `Answer_Hash`, question
  normalization and category matching for word answers. No I/O, no
  randomness.
- **`lib/board/answer-lists.ts`** (new) — pure per-spirit `Answer_Lists`
  data, the Word_Answer catalog, keyed by spirit id and `Answer_Category`.
- **`lib/board/sequence.ts`** (new) — pure schedule builder: turns a
  `Board_Answer` string into an ordered list of Planchette events (glide,
  dwell/glow, word-pause, rest) with absolute offsets in ms, given
  `Board_Timing` and a `reducedMotion` flag. Replaces the character-stream
  consumption in `lib/board/driver.ts`.
- **`lib/board/timing.ts`** (replaced) — now a self-contained module of
  constants (no import from `lib/stream/pacing`), plus the pure
  `computeRevealTiming(wordCount, reducedMotion)` and
  `computeSequenceTiming(boardAnswer, options)` functions (hard 8 s cap).
- **`lib/board/turn-scope.ts`** (new) — `TurnScope`, the single owner of
  every timer and the abort signal of one question.
- **`lib/board/driver.ts`** (replaced) — consumes one `Board_Answer` and
  the event schedule from `lib/board/sequence.ts`, runs it against a
  `BoardActuator` with real timers, and reports when it is finished.
  `BoardActuator` keeps `moveTo`, `glow`, `driftOff`, gains optional
  duration arguments and a new `hesitate` method. All timers go through the
  turn scope.
- **`lib/board/reveal.ts`** (new) — pure-ish scheduler for the
  Poetic_Reveal: given a start time, `Board_Timing`, and a stream of
  `Reveal_Word`s becoming available over time, decides when each word's
  fade-in should start. Built so it can be driven by fake timers in tests
  without touching chunk arrival timing directly (see Components below).
- **`lib/stream/frames.ts`** (extended) — adds `BoardFrame` to
  `StreamFrame`.
- **`lib/session/types.ts`** (extended) — adds `boardAnswer?: string` to
  `Exchange`.
- **`lib/session/store.ts`** (extended) — `recordExchange` accepts and
  stores `boardAnswer`.
- **`app/api/ask/route.ts`** (extended) — computes the `Board_Answer`
  before streaming, emits one `board` frame per segment (reply and,
  for closing, final), passes `boardAnswer` to `recordExchange`.
- **`components/seance/*`** — `OuijaBoard` switches from feeding reply
  characters into the driver to feeding one `Board_Answer` string;
  `Board`/`seance-client` gain the buffering + reveal-gating state machine;
  `ApparitionText` is replaced for the reply by a new
  `components/seance/poetic-reveal.tsx` that renders only the words
  released so far.

### Why a new `lib/board/answer.ts` instead of extending `engine.ts`

`lib/spirits/engine.ts` already has `matchCategory` (3 keyword categories)
and a stable FNV-1a hash (`stableHash`), used to pick a *poetic* reply
template. The Board_Answer needs its own category set (`Answer_Category`:
warning, place, time, person, generic — distinct from the poetic engine's
love/death/future/generic) and its own hash input (spirit id +
Normalized_Question + exchange count, not spirit id + category as
`selectReply` does). Reusing `stableHash` (exported) avoids a second hash
implementation, but the category and selection logic for Board_Answers is
independent of the poetic engine's categories, so it lives in
`lib/board/answer.ts` and only imports the hash helper.

## Components and Interfaces

### `lib/board/answer.ts`

```ts
export type AnswerCategory = "warning" | "place" | "time" | "person" | "generic"

export interface PreviousBoardAnswer {
  /** The boardAnswer of the most recent stored Exchange, if any. */
  value: string | null
}

export interface AnswerSelectorInput {
  spiritId: string
  question: string
  exchangeCount: number
  sessionStatus: "open" | "closing" | "closed"
  previousBoardAnswer: string | null
  /** True once this exchange brings the veil to 0 (Requirement 5.1). */
  isClosingExchange: boolean
}

export function isYesNoQuestion(question: string): boolean
export function normalizeQuestion(question: string): string
export function matchAnswerCategory(question: string): AnswerCategory
export function selectBoardAnswer(input: AnswerSelectorInput): string
```

- `isYesNoQuestion` trims leading whitespace/punctuation, takes the first
  word by a Unicode-aware word-boundary split, lowercases it, and checks
  membership in the fixed auxiliary list from Requirement 1.1. Never
  throws: a non-string-shaped edge case (empty, whitespace-only,
  punctuation-only) simply yields no first word, so it returns `false`.
- `normalizeQuestion` implements the Glossary's `Normalized_Question`:
  trim, lowercase, strip Unicode `P`/`S` categories with
  `question.replace(/[\p{P}\p{S}]/gu, "")`, collapse whitespace, trim
  again.
- `selectBoardAnswer`:
  1. `isClosingExchange` → return `"GOODBYE"`.
  2. `isYesNoQuestion(question)` → compute `Answer_Hash(spiritId,
     normalizeQuestion(question), exchangeCount)` with FNV-1a over the
     UTF-8 bytes of `` `${spiritId}\u0000${normalized}\u0000${exchangeCount}` ``
     (the `\u0000` separator cannot occur in a spirit id, satisfying the
     Glossary's requirement); even → `"YES"`, odd → `"NO"`.
  3. Otherwise: `category = matchAnswerCategory(question)`, look up
     `ANSWER_LISTS[spiritId][category]` (falling back to `generic` if a
     spirit/category pairing is ever missing defensively), pick index
     `Answer_Hash(spiritId, normalizeQuestion(question), exchangeCount) %
     list.length`, then apply the no-repeat rule: if the picked entry
     equals `previousBoardAnswer`, advance to `(index + 1) % list.length`
     (Requirement 4.2's wrap-around), which is skipped entirely when
     `previousBoardAnswer` is `YES`, `NO`, `GOODBYE`, or `null` only in the
     sense that those values can never equal a Word_Answer string, so the
     comparison naturally exempts them (Requirement 4.3) without a special
     case.

This function is pure and synchronous: no network, no env var reads
(Requirement 12.1).

### `lib/board/answer-lists.ts`

```ts
export const ANSWER_LISTS: Readonly<
  Record<string, Readonly<Record<AnswerCategory, readonly string[]>>>
>
```

Keyed by the three existing spirit ids (`morwenna`, `ambrose`, `lucinda`
from `lib/spirits/catalog.ts`). Each spirit gets at least 4 entries per
category, all uppercase A-Z and single spaces, 1-2 words, ≤12 characters,
written in that spirit's voice (e.g. Morwenna: `"BEWARE"`, `"THE TIDE"`,
`"NOT YET"`, `"THE DEEP"`; Ambrose: `"REGRETTABLY"`, `"THE GRAVE"`,
`"IN TIME"`, `"A STRANGER"`; Lucinda: `"ENCORE"`, `"BACKSTAGE"`,
`"TOO SOON"`, `"THE BAND"`). At least one entry per spirit is not reused by
any other spirit's lists, satisfying Requirement 3.6.

`matchAnswerCategory` reuses the same keyword-matching shape as
`lib/spirits/engine.ts`'s `matchCategory` (ordered regex table, first match
wins, default `"generic"`), with its own keyword sets for warning
(danger/warn/careful/afraid/safe), place (where/place/house/room/here),
time (when/time/soon/late/hour), and person (who/person/someone/name).

### `lib/board/timing.ts` (replacement)

```ts
// Nominal sequence values
export const GLIDE_MS = 900
export const DWELL_MS = 700
export const WORD_PAUSE_MS = 1100 // > DWELL_MS
export const HESITATION_MIN_MS = 600
export const HESITATION_MAX_MS = 1200

// Floors for scaling
export const MIN_GLIDE_MS = 250
export const MIN_DWELL_MS = 200
export const MIN_WORD_PAUSE_MS = 300

// Hard cap and reduced motion
export const BOARD_ANSWER_MAX_MS = 8000
export const REDUCED_DWELL_MS = 150 // <= 200 ms

// Reveal
export const WORD_INTERVAL_MS = 280
export const WORD_FADE_DURATION_MS = 600
export const MAX_REVEAL_DURATION_MS = 8000
export const REDUCED_REVEAL_DURATION_MS = 500 // <= 1000 ms

// Kept from the previous module, same names and values
export const BOARD_FADE_MS = 3000
export const DRIFT_OFF_MS = /* unchanged */
export const GOODBYE_HOLD_MS = 30 * 35 // 1050 ms, unchanged

export interface RevealTiming {
  revealIntervalMs: number
  revealDurationMs: number
}

/** Requirement 10.3, pure. n = number of Reveal_Words. */
export function computeRevealTiming(
  wordCount: number,
  reducedMotion: boolean
): RevealTiming

export interface SequenceTiming {
  glideMs: number
  dwellMs: number
  wordPauseMs: number
  hesitationMs: number
  totalMs: number
}

/** Requirements 8.5 to 8.17, pure. */
export function computeSequenceTiming(
  boardAnswer: string,
  options: { reducedMotion: boolean; hesitationMs: number }
): SequenceTiming
```

All timing constants live here and nowhere else (Requirement 8.1). No import
from `lib/stream/pacing` (Requirement 8.7). `computeRevealTiming` implements
the Requirement 10.3 formula:

- `n === 0` gives `{ revealIntervalMs: WORD_INTERVAL_MS, revealDurationMs: 0 }`
- `n === 1` gives `{ revealIntervalMs: WORD_INTERVAL_MS, revealDurationMs: WORD_FADE_DURATION_MS }`
- `n > 1` gives `revealIntervalMs = min(WORD_INTERVAL_MS, (MAX_REVEAL_DURATION_MS - WORD_FADE_DURATION_MS) / (n - 1))` and `revealDurationMs = (n - 1) * revealIntervalMs + WORD_FADE_DURATION_MS`
- Under `reducedMotion`, the duration is bounded by
  `REDUCED_REVEAL_DURATION_MS`, divided evenly across `n` words (`0` for
  `n === 0`), with no fade component.

#### Board_Timing: hard 8 s cap

`computeSequenceDurationMs` is removed, together with every "< 10 s" claim.
The only duration function is `computeSequenceTiming`, which both computes
the per-step values and enforces `BOARD_ANSWER_MAX_MS` (8000 ms).

Inputs and definitions:

- `L` = number of target stops: the number of letters of a Word_Answer, or
  `1` for `YES`, `NO` and `GOODBYE` (Requirement 7.3).
- `W` = number of words: `spaces + 1` for a Word_Answer, otherwise `1`.
- `H` = `clamp(hesitationMs, HESITATION_MIN_MS, HESITATION_MAX_MS)`, and `0`
  under Reduced_Motion. The caller samples `hesitationMs` (the driver) so the
  function stays pure and deterministic.

Normal motion algorithm:

1. `nominal = L * (GLIDE_MS + DWELL_MS) + (W - 1) * WORD_PAUSE_MS`
2. If `H + nominal <= 8000`, use the nominal `glide`, `dwell` and
   `wordPause`.
3. Otherwise `s = (8000 - H) / nominal`, and
   `glideMs = max(MIN_GLIDE_MS, floor(GLIDE_MS * s))`,
   `dwellMs = max(MIN_DWELL_MS, floor(DWELL_MS * s))`,
   `wordPauseMs = max(MIN_WORD_PAUSE_MS, floor(WORD_PAUSE_MS * s))`.
   Because `s < 1`, no value exceeds its nominal value. Flooring to integer
   milliseconds keeps the total at or below 8000.
4. `totalMs = H + L * (glideMs + dwellMs) + (W - 1) * wordPauseMs`.

Worked numbers (with the maximum `H = 1200`):

| Board_Answer | L | W | Nominal part | Result |
| --- | --- | --- | --- | --- |
| `YES`, `NO`, `GOODBYE` | 1 | 1 | 1600 | nominal, total 1200 + 1600 = 2800 ms |
| 4 letters, one word | 4 | 1 | 6400 | nominal fits: 1200 + 4 * 1600 = 7600 ms |
| 5 letters, one word | 5 | 1 | 8000 | `s` = 6800 / 8000 = 0.85, glide 765, dwell 595, total 8000 ms |
| 12 letters, one word | 12 | 1 | 19200 | `s` = 6800 / 19200 = 0.354, glide 318, dwell 247, total 1200 + 12 * 565 = 7980 ms |
| two words, 11 letters | 11 | 2 | 18700 | `s` = 6800 / 18700 = 0.364, glide 327, dwell 254, wordPause 400, total 1200 + 11 * 581 + 400 = 7991 ms |

Why the floors exist: with every value at its floor, the worst case is
`12 letters, one word` = 1200 + 12 * (250 + 200) + 0 = 6600 ms, and
`two words, 11 letters` = 1200 + 11 * 450 + 300 = 6450 ms. Both are below
8000 ms, so for every Board_Answer of at most 12 characters the cap is
always achievable and the floors never prevent it. For these answers the
uniform factor `s` stays above 0.35, which is above every floor ratio
(250 / 900 = 0.278, 200 / 700 = 0.286, 300 / 1100 = 0.273), so in practice
the floors act as a guard that keeps the animation readable if a constant is
retuned or an out-of-range answer reaches the function. If an out-of-range
answer still exceeds 8000 ms after the floors, `H` is reduced toward 0 to
fit (Requirement 8.14). Such answers are rejected earlier by
`isValidBoardAnswer`.

Reduced motion: `H = 0`, no hesitation event and no glide animation (the
Planchette jumps, `glideMs = 0`), `dwellMs = REDUCED_DWELL_MS`,
`wordPauseMs = REDUCED_DWELL_MS`, and
`totalMs = L * REDUCED_DWELL_MS + (W - 1) * REDUCED_DWELL_MS`. For 12
letters this is 1800 ms at most. No scaling applies (Requirement 8.16).

The GOODBYE hold (`GOODBYE_HOLD_MS`) before `driftOff` starts after the
answer finished and is not part of `totalMs` (Requirement 8.6). The reveal
and the idle time after the answer are also outside `totalMs`.

Properties guaranteed by `computeSequenceTiming` (tested as Property 11):
`totalMs <= 8000`; every returned `glideMs`, `dwellMs` and `wordPauseMs` is
at least its floor (or exactly `0` / `REDUCED_DWELL_MS` under Reduced_Motion
as defined above); no value is above its nominal value.

### `lib/board/sequence.ts`

```ts
export type PlanchetteEvent =
  | { kind: "hesitate"; atMs: number; durationMs: number }
  | { kind: "glide"; atMs: number; durationMs: number; target: string }
  | { kind: "dwell"; atMs: number; durationMs: number; target: string }
  | { kind: "wordPause"; atMs: number; durationMs: number }
  | { kind: "rest"; atMs: number }

/**
 * Pure schedule builder (it does not call back anything). It calls
 * computeSequenceTiming and uses only that function's output for every
 * duration and offset.
 */
export function buildSequence(
  boardAnswer: string,
  options: { reducedMotion: boolean; hesitationMs: number }
): PlanchetteEvent[]
```

`buildSequence` has no duration constants of its own. For a Word_Answer,
each letter becomes a `glide` followed by a `dwell`; each space becomes a
`wordPause`; the schedule ends with `rest` after the last `dwell`. The
`hesitate` event is first and is omitted under Reduced_Motion. For
`YES`, `NO` and `GOODBYE`, the schedule is `hesitate`, one `glide`, one
`dwell` and `rest`. The `rest` event's `atMs` equals `totalMs`.

### `lib/board/driver.ts` (replacement)

```ts
export interface BoardActuator {
  moveTo(position: { x: number; y: number }, durationMs?: number): void
  glow(key: SlotKey, durationMs?: number): void
  driftOff(): void
  /** New: the slow Hesitation wobble. */
  hesitate(durationMs: number): void
}

export interface BoardSequenceDriver {
  /** Starts a sequence. Cancels a sequence still running in the same scope. */
  play(
    boardAnswer: string,
    options: { reducedMotion: boolean; scope: TurnScope }
  ): void
  /** Jumps to the final state (see Skip). Idempotent. */
  settle(): void
  isFinished(): boolean
  onFinished(callback: () => void): () => void
}

export function createBoardSequenceDriver(
  actuator: BoardActuator
): BoardSequenceDriver
```

`play` samples `hesitationMs` in `[HESITATION_MIN_MS, HESITATION_MAX_MS]`
(`0` under Reduced_Motion), calls `buildSequence`, and schedules one timer per
event with `scope.setTimeout`, never `setTimeout` directly. It passes the
`glide` event's `durationMs` (`glideMs` from `computeSequenceTiming`) to
`actuator.moveTo`. For a new Board_Frame in a running sequence the
caller cancels the old scope timers (Requirement 9.5) and `play` starts from
the Planchette's current position. `dispose()` is removed: cleanup is
`scope.cancel()`. `GOODBYE` additionally calls `actuator.driftOff` after
`GOODBYE_HOLD_MS` once finished, using `scope.setTimeout`. The driver no
longer owns a reveal queue: `reset()` and `push()` of the old driver are
removed, since the Poetic_Reply no longer drives the Planchette
(Requirement 7.4).

### Event contract: sequence.ts and driver.ts

`sequence.ts` is a pure schedule builder that returns `PlanchetteEvent`
values. It does not emit callbacks. The driver translates events into
actuator calls and callbacks.

| Event (payload) | Driver action | Vocabulary | Emitted by the old driver.ts? |
| --- | --- | --- | --- |
| `hesitate { atMs, durationMs }` | `actuator.hesitate(durationMs)` (NEW method) | wobble before the first glide | No. The old driver had no hesitate. |
| `glide { atMs, durationMs, target }` | `actuator.moveTo(letterToPosition(target), durationMs)`. The existing method gets a new optional 2nd argument. `durationMs` is `0` under Reduced_Motion and after Skip. | glide-start | Partly. The old driver called `moveTo(position)` per slot without a duration. |
| `dwell { atMs, durationMs, target }` | `actuator.glow(target, durationMs)`. The existing method gets a new optional 2nd argument. | letter-landed | Partly. The old driver called `glow(key)` per slot without a duration. |
| `wordPause { atMs, durationMs }` | No actuator call. Timing only. | pause between words | No. The old driver had no word pause. |
| `rest { atMs }` | Driver `onFinished` callbacks (NEW). For `GOODBYE`, after `GOODBYE_HOLD_MS` (`0` after Skip), `actuator.driftOff()` (existing). | answer-complete, then goodbye-hold | Partly. The old driver called `driftOff()` after the GOODBYE hold, but had no finished callback, and called `moveTo(REST_POSITION)` after `REST_AFTER_MS` idle (dropped, see below). |

Bridge to the user's vocabulary: letter-landed = `dwell` / `glow`;
glide-start = `glide` / `moveTo`; answer-complete = `rest` / `onFinished`;
goodbye-hold = a `GOODBYE_HOLD_MS` timer, then `driftOff`.

The old driver had no durations at all, no `hesitate`, no `wordPause` and no
finished callback. Those are the additions. The `hesitate` call has no sound
mapping (see the compatibility section).

### Planchette targets and layout.ts

Every Planchette target comes from `letterToPosition` in
`lib/board/layout.ts`. This feature does not modify `layout.ts`, so
`lib/board/layout.test.ts` stays valid.

- The driver resolves each `glide` and `dwell` event target with
  `letterToPosition(target)` and requires `kind === "slot"`.
- Targets are the keys `"A"` to `"Z"`, `"YES"`, `"NO"` and `"GOODBYE"`, which
  are all in `BOARD_SLOTS`.
- A space never reaches `letterToPosition`. A space becomes a `wordPause`
  event. `letterToPosition(" ")` would return `REST_POSITION`, and must not be
  used for movement.
- `REST_POSITION` is not used by the new sequence. The Planchette stays on its
  last target until the next sequence. The old idle return,
  `moveTo(REST_POSITION)` after `REST_AFTER_MS`, is dropped, which Requirement
  10.4's "remain resting on the last target or return to rest" allows. The
  clean state of Requirement 15.3 sets the Planchette to its rest position
  through the actuator reset when a new question starts.

The property "every non-space character of a Board_Answer has a defined
target" is: for every character `c` of every answer produced by the
Answer_Selector, `letterToPosition(c).kind === "slot"`, and for `YES`, `NO` and
`GOODBYE`, `letterToPosition(answer).kind === "slot"` (Property 11).

### Turn cancellation scope

One mechanism owns all cancellation: `TurnScope`, in the new file
`lib/board/turn-scope.ts`.

```ts
export interface TurnScope {
  readonly signal: AbortSignal            // passed to fetch in the ask request
  setTimeout(fn: () => void, ms: number): number  // registered timers; callbacks are dropped if the scope is cancelled
  clearTimers(): void                     // clears every registered timer (the shared path)
  onSkip(listener: () => void): () => void
  skip(): void                            // clearTimers() then notify skip listeners; does NOT abort
  cancel(): void                          // clearTimers() + abort(); idempotent
  readonly cancelled: boolean
}
export function createTurnScope(): TurnScope
```

It wraps one `AbortController` plus a `Set` of timer ids. `setTimeout` on a
cancelled scope is a no-op (it returns `-1` and registers nothing), so a late
caller cannot schedule anything. A registered callback removes its own id from
the set when it fires and is dropped if the scope was cancelled in between.

**Who creates it.** `seance-client.tsx` `ask()` creates exactly one new scope
per submitted question, after calling `cancel()` on the previous turn's
scope.

**Who passes it down.** The scope is held in the seance stream context
(`components/seance/seance-stream-context.tsx`) as `turn`. It is passed to
`driver.play(answer, { reducedMotion, scope })` and to `PoeticReveal`, which
schedules all of its timers with `scope.setTimeout` and subscribes with
`scope.onSkip`.

**Who calls it.**

- `cancel()` is called by (a) `seance-client` when a new question is
  submitted, (b) the unmount cleanup of `seance-client`'s effect, and (c) the
  route-hidden and bfcache handling keyed on `useRouter().bfcacheId` and
  visibility, as in the steering notes. A hidden route cancels. On return, the
  UI shows the recorded exchanges and starts a fresh state, and does not
  resume.
- `skip()` is called only by the Board skip handlers (see Skip).

The driver, the reveal controller and the sequence code never create their own
`AbortController` and never call `clearTimeout` directly. They only register
timers through the scope.

**Client flow in `ask()`:**

1. `turn?.cancel()` for the previous scope, then reset state to clean
   (Requirement 15.3).
2. `const scope = createTurnScope()`, stored in the stream context as `turn`.
3. `fetch("/api/ask", { signal: scope.signal, ... })`.
4. On `board` frame: validate, then `driver.play(answer, { reducedMotion, scope })`.
5. In `catch`, an `AbortError` (or `scope.cancelled`) is not shown as an error
   (Requirement 15.5). Any other failure keeps the existing error path.

The `abortRef.current === controller` check of the previous client is
replaced by `scope.cancelled`.

### Skip

Behavior is exactly Requirement 16.

**Mechanism.** The Board surface offers three entry points, and all call
`turn.skip()`:

1. The whole Board surface has an `onClick` handler (works for mouse, touch and
   pen through `click`). It does nothing unless a sequence or a reveal is
   active (Requirement 16.10).
2. A keyboard-reachable `<button>` labelled "Skip", visible on focus. It is
   rendered only while a sequence or reveal is active. It uses the existing
   `Button` from `components/ui`, a Phosphor icon is optional, and theme tokens
   only.
3. An Escape `keydown` handler registered on the Board while active.

**`skip()` flow.**

1. `skip()` is idempotent through a `skipped` flag on the scope. A second call
   does nothing (Requirement 16.9).
2. It first calls the same `clearTimers()` that `cancel()` uses (Requirements
   15.9, 16.6), so no Planchette timer or Reveal_Timer scheduled earlier fires
   afterwards.
3. It then notifies the `onSkip` listeners:
   - **Driver.** `driver.settle()` jumps the Planchette with
     `actuator.moveTo(finalPosition, 0)` and reports one
     `glow(finalKey)`, so at most one move and at most one glow reach the
     actuator (Requirement 16.16). It marks the driver finished and fires the
     `onFinished` callbacks, so the live region, the "The board spelled" label
     and the reveal gate behave as after a natural finish (Requirement 16.3).
     For `GOODBYE` it calls `driftOff` immediately, without the hold
     (Requirement 16.8). If the sequence had already finished, `settle` does
     nothing.
   - **Reveal controller.** It sets `revealAll = true`, so every complete word
     renders immediately without a fade (as under Reduced_Motion), and any
     word that becomes complete later also renders as soon as it is complete
     (Requirements 16.4, 16.5).
4. `skip()` never aborts the request. The stream continues, the Poetic_Reply is
   kept, and the stored Exchange and Board_Answer are unchanged
   (Requirements 16.7, 16.15).

Reduced_Motion needs no separate path, since the same handlers apply
(Requirement 16.14).

### `lib/board/reveal.ts`

```ts
export interface RevealWord {
  text: string
  /** Index into the ordered sequence of words for this reply. */
  index: number
}

export interface RevealSchedule {
  /** Epoch-relative ms, from the Poetic_Reveal's own start. */
  startAtMs(index: number): number
  totalWords: number
}

/** Splits text into Reveal_Words: maximal runs of non-whitespace. */
export function splitRevealWords(text: string): string[]

/**
 * Pure. Given the eventual word count (if known) or null (unknown, still
 * streaming), returns the per-word start offset from the Poetic_Reveal's
 * start, using computeRevealTiming. When totalWords is unknown, callers use
 * the n=∞ case: they re-derive revealIntervalMs = WORD_INTERVAL_MS until
 * the real count is known at the done frame, then any already-scheduled
 * word keeps its original offset (interval only shrinks for later words,
 * never retroactively, so earlier timings never change).
 */
export function wordStartOffsetMs(
  index: number,
  revealIntervalMs: number
): number
```

The actual "don't reveal before complete, don't reveal before scheduled"
policy (Requirement 10.5/10.9) is implemented by the client reveal
controller in `components/seance/poetic-reveal.tsx` (see below), which is
the one place that has both wall-clock timers and word-completion
knowledge; `lib/board/reveal.ts` stays a pure helper so its timing math is
unit/property-testable without React or fake-timer plumbing.

**Skip in the reveal.** The reveal controller schedules every word with
`scope.setTimeout`. After `skip()`, it sets `revealAll = true`: all complete
words render at once without a fade, and a word that becomes complete later is
rendered immediately. `wordStartOffsetMs` is not used once `revealAll` is
true.

### `lib/stream/frames.ts` (extended)

```ts
export interface BoardFrame {
  type: "board"
  answer: string
}

export type StreamFrame = BoardFrame | ChunkFrame | DoneFrame
```

`encodeFrame`/`decodeFrames` need no logic changes: both already operate
generically on `JSON.stringify`/`JSON.parse` over the `StreamFrame` union.
Only the type and the round-trip property's generator change.

### `app/api/ask/route.ts` (extended)

Before the reply segment's loop:

```ts
const boardAnswer = selectBoardAnswer({
  spiritId: spirit.id,
  question,
  exchangeCount: current.exchangeCount,
  sessionStatus: current.status,
  previousBoardAnswer: previousBoardAnswerOf(current),
  isClosingExchange: false, // this call always precedes the normal reply
})
yield encodeFrame({ type: "board", answer: boardAnswer })
```

`previousBoardAnswerOf(session)` reads
`session.exchanges.at(-1)?.boardAnswer ?? null` (Requirement 4's
`Previous_Board_Answer`, naturally respecting the store's existing 50-cap
eviction since it only ever looks at the last stored element, Requirement
4.6). `recordExchange` gains a `boardAnswer` field on its `NewExchange`
input and stores it on the `Exchange`.

For the closing branch, after `sessionStore.beginClosing`, the route emits
a second `board` frame with `answer: "GOODBYE"` after the `done` frame and
before the final segment's first chunk (Requirement 6.3; the `done` frame is
the segment boundary), calling `selectBoardAnswer` with
`isClosingExchange: true` so the exempt-from-no-repeat rule falls out of
the same function rather than a special case in the route.

### Client: `components/seance/poetic-reveal.tsx` (new)

```ts
interface PoeticRevealProps {
  /** Full text received so far (may still be growing). */
  text: string
  /** True once no more text will arrive for this segment (done frame seen). */
  complete: boolean
  /** Gate: reveal does not start until this becomes true. */
  canStart: boolean
  reducedMotion: boolean
  /** The turn scope: every timer goes through scope.setTimeout. */
  scope: TurnScope
  className?: string
}
```

Internally keeps: `startedAt: number | null` (set once, on the first
render where `canStart` is true and at least one `Reveal_Word` exists),
`revealedCount` (driven by one `setTimeout` chain scheduled from
`startedAt`, each tick computing the next word's offset via
`wordStartOffsetMs`/`computeRevealTiming` fed by the *current* total known
word count — recomputed only forward, never shrinking an elapsed word's
already-fired time, so a growing total cannot retroactively change past
start times, which is what makes the schedule instance-independent of
chunk pacing, Requirement 10.9). If a word at `revealedCount` is not yet
present in `text` when its scheduled time fires, the timer re-arms for a
short poll interval instead of firing early (Requirement 10.5: "no earlier
than it is complete").

Each revealed word renders as its own `<span>` that mounts with a
CSS/Framer `motion` fade (consistent with the Motion steering rule:
Motion package for orchestrated reveals, respecting
`prefers-reduced-motion`). Under `reducedMotion`, words are appended
without an animated fade (opacity set instantly), matching the existing
`ApparitionText`/`apparition-char` pattern used elsewhere in this
component tree, but driven by `revealedCount` rather than by total text
length.

`Board` (`components/seance/board.tsx`) replaces its direct
`ApparitionText text={reply}` usage with `PoeticReveal`, wiring `canStart`
to "the Board_Answer sequence for this turn is finished" (exposed from a
new `useBoardSequence` hook wrapping `createBoardSequenceDriver`) and
`complete` to "a done frame (or the stream's end) has been seen for this
segment."

**Hold rule for the closing final segment (Requirement 10.15).** The final
segment's board answer (`finalBoardAnswer`) and final text (`finalText`)
are held, not shown and not fed to the driver, until the reply's
Poetic_Reveal has finished or been skipped. Then the GOODBYE sequence plays.
When it finishes, the final text's Poetic_Reveal starts (Requirement 10.13).

### `components/seance/ouija-board.tsx` (updated)

Replaces `createBoardDriver` (old character-queue driver) with
`createBoardSequenceDriver`. Instead of watching `reply`/`finalText`
length deltas, it watches a new `boardAnswer: string | null` prop: when it
changes to a non-null value, call
`driver.play(boardAnswer, { reducedMotion, scope })`, where `scope` is
`turn` from the stream context. The `driftOff` wiring for `GOODBYE` stays as
today. The `BoardActuator` it supplies implements `moveTo(position,
durationMs)`, `glow(key, durationMs)`, `driftOff()` and the new
`hesitate(durationMs)`.

**Skip in OuijaBoard.** The board surface element gets the `onClick` handler
and an Escape `keydown` handler while a sequence or reveal is active, and
renders the "Skip" `Button`. All three call `turn.skip()`. OuijaBoard
subscribes `driver.settle` to `scope.onSkip`. `settle` moves the Planchette
with `moveTo(finalPosition, 0)` and reports one glow.

For a closing exchange, `OuijaBoard` receives the final segment's
`finalBoardAnswer` only after the reply's Poetic_Reveal has finished or been
skipped (hold rule, Requirement 10.15), so the GOODBYE sequence never
overlaps the reply reveal.

### `components/seance/board.tsx` (updated)

`Board` owns the `turn` scope from the stream context and wires the Skip: it
tracks `active` (a sequence or a reveal is running) and passes it to
`OuijaBoard` for the click, Escape and button handlers, then renders
`PoeticReveal` with `scope={turn}`. After a skip, `canStart` is `true` (the
driver's `onFinished` fires from `settle`), and `PoeticReveal` shows all
available words at once.

### Client stream handling: `components/seance/seance-client.tsx` / `lib/stream/live-exchange.ts`

`StreamFrame` handling in `ask()` gains a branch for `frame.type ===
"board"`:

- **Done-boundary routing (Requirement 6.7).** The `done` frame is the
  segment boundary: the reply segment runs from stream open to the `done`
  frame, the final segment starts after it. `ask()` routes by the existing
  local `done`/`closing` booleans (reset on `open`): a `board` frame received
  before `done` is dispatched as the `"board"` action; a `board` frame
  received after a `done` frame with `closing: true` is dispatched as the
  `"final-board"` action; any other `board` frame is dropped. There is no
  `boardAccepted` boolean. The reducer enforces "after the first chunk frame
  of the same segment" itself (see below).
- Accepted only if `frame.answer` matches one of `YES`, `NO`, `GOODBYE`, or
  the Word_Answer shape (`/^[A-Z]+( [A-Z]+)?$/` with length ≤ 12) —
  validated by a new pure `isValidBoardAnswer` export of
  `lib/board/answer.ts`; otherwise the frame is discarded and the reply
  renders with no Planchette sequence, `canStart` becomes `true`
  immediately (Requirement 6.5).
- `live-exchange.ts`'s `StreamAction`/`StreamState` gain `boardAnswer:
  string | null` on `LiveExchange`, a `finalBoardAnswer: string | null`
  field on `StreamState` (next to `finalText`), and two actions:
  - `"board"`: accepted only while `phase === "streaming"`, with
    `reply === ""` (no chunk yet) and `boardAnswer === null`; otherwise
    ignored.
  - `"final-board"`: modelled on `"final-chunk"` (not gated on the live
    phase, because the exchange is already in `reconciling` after `done`);
    accepted only when `finalText === ""`, `finalBoardAnswer === null` and
    the answer is exactly `GOODBYE`; otherwise ignored.
  - `"open"` resets `finalBoardAnswer` to `null`.
  Both routes in `ask()` still require `isValidBoardAnswer`.

Requirement 6.6 (stream ends without done ⇒ failed) needs no new branch:
the existing `if (!done) throw new Error(...)` / `dispatch({ type: "fail"
})` path already fires regardless of whether a `board` frame was seen,
since nothing about `board` frame handling sets `done`.

**Turn scope in the client.** `ask()` creates one `TurnScope` per question as
described in "Turn cancellation scope", and the effect cleanup of
`seance-client` calls `turn.cancel()` on unmount.

### Accessibility: live region

`Board`'s existing `aria-live="polite"` container (already wrapping the
reply text) gains the Board_Answer: once the sequence finishes, a visually
present (not `sr-only`, consistent with Requirement 11.3's visible label)
`<p>` reading `` `The board spelled: ${boardAnswer}` `` is inserted before
the `PoeticReveal`, inside the same live region, so assistive tech
announces it once (Requirement 14.1). This reuses the exact label string
`components/seance/spirit-log-list.tsx`/`exchange-card.tsx` render for
historical exchanges (Requirement 11.3/11.4), implemented as one shared
`BOARD_SPELLED_PREFIX = "The board spelled: "` constant (new, small, in
`lib/board/answer.ts` or a shared constants spot) so the two call sites
can't drift.

### `components/seance/exchange-card.tsx` (extended)

```ts
type ExchangeCardProps = {
  question: string
  reply: string
  spiritName: string
  boardAnswer?: string | null // new
  inProgress?: boolean
  className?: string
}
```

Renders the `"The board spelled: "` line only when `boardAnswer` is a
non-empty string (Requirement 11.3/11.5 — legacy Exchanges with no
`boardAnswer` render unchanged). `spirit-log-list.tsx` passes
`exchange.boardAnswer` through.

## Data Models

```ts
// lib/session/types.ts (extended)
export interface Exchange {
  id: string
  question: string
  reply: string
  spiritId: string
  timestamp: number
  /** The Board_Answer spelled for this exchange. Absent on legacy data. */
  boardAnswer?: string
}
```

```ts
// lib/session/store.ts (extended)
export interface NewExchange {
  question: string
  reply: string
  boardAnswer: string
}
```

`recordExchange` is updated to copy `input.boardAnswer` onto the created
`Exchange`. No other `Session`/`Exchange` field changes (Requirement
11.6); `MAX_EXCHANGES` eviction logic is untouched.

```ts
// lib/stream/frames.ts (extended)
export interface BoardFrame {
  type: "board"
  answer: string
}
export type StreamFrame = BoardFrame | ChunkFrame | DoneFrame
```

```ts
// lib/stream/live-exchange.ts (extended)
export interface LiveExchange {
  question: string
  spiritId: string
  spiritName: string
  reply: string
  phase: "streaming" | "reconciling"
  exchangeId: string | null
  /** New. Null until a valid board frame is accepted. */
  boardAnswer: string | null
}
// StreamState (new field, next to `finalText`; reset to null by "open"):
//   finalBoardAnswer: string | null  // the closing segment's GOODBYE
export type StreamAction =
  | { type: "open"; question: string; spiritId: string; spiritName: string }
  | { type: "board"; answer: string } // new, reply segment
  | { type: "final-board"; answer: string } // new, final segment (GOODBYE)
  | { type: "reply-chunk"; chunk: string }
  | { type: "final-chunk"; chunk: string }
  | { type: "done"; exchangeId: string }
  | { type: "fail" }
  | { type: "reconciled"; recordedIds: readonly string[] }
```

## Compatibility with `lib/sound` (out of scope, must not change)

No file under `lib/sound/` or `.kiro/specs/seance-sound-design/` is edited by
this feature. The facts below were verified in the workspace.

1. **Sound implementation status.** `components/sound` and
   `lib/sound/engine.ts` do not exist yet. Only `lib/sound/mapping.ts` exists.
   `useSoundEngineEvents` is specified but not implemented (the sound
   `tasks.md` is unchecked).
2. **mapping.ts imports.** `lib/sound/mapping.ts` imports only `clampVeil` from
   `lib/board/atmosphere.ts`, which this feature does not change.
3. **Timing constants.** The sound spec reads exactly one constant from
   `lib/board/timing.ts`: `BOARD_FADE_MS` (3000). It is kept with the same name
   and value. The sound spec does not import `GOODBYE_HOLD_MS`,
   `DRIFT_OFF_MS` or `REST_AFTER_MS`. (An earlier version of this design
   claimed otherwise. That claim was incorrect and is removed.)
   `DRIFT_OFF_MS` and `GOODBYE_HOLD_MS` are kept anyway for the board's own
   use, and `GOODBYE_HOLD_MS` stays `30 * 35 = 1050` ms. `REST_AFTER_MS` and the
   old reveal-derived constants (`BOARD_REVEAL_DELAY_MS`,
   `PLANCHETTE_GLIDE_MS`, `LETTER_GLOW_DELAY_MS`, `LETTER_GLOW_MS`) are removed.
4. **What the sound spec depends on.** `useSoundEngineEvents` depends on nothing
   from `sequence.ts`. It depends only on the `BoardActuator` wrapper in
   `OuijaBoard` receiving `moveTo`, `glow` and `driftOff` calls, each reported
   as `{ type: "move" | "glow" | "drift-off" }` with no payload, plus
   `veilThickness` and `closing` passed from `Board`. This design keeps those
   three actuator methods and calls them in the same situations: `move` per
   glide, `glow` per landed letter, `drift-off` on GOODBYE. It only adds an
   optional 2nd argument to `moveTo` and `glow`, and a new `hesitate` method.
   The sound wrapper may ignore `hesitate`, which has no sound mapping.
5. **Statements in the sound spec that become stale.** The sound requirements
   say the driver "is unchanged", mention a return-to-rest `moveTo`, and assume
   a 35 ms letter tick. With this feature, ticks are about 700 ms apart, the
   rest-return move no longer happens, and the driver is replaced. The sound
   spec files are not edited here.

**Coordination note.** Both specs edit `components/seance/ouija-board.tsx`.
Whichever lands second must keep the other's calls: `reportBoardEvent` in the
`moveTo`, `glow` and `driftOff` callbacks, and the `hesitate` method.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across
all valid executions of a system — essentially, a formal statement about
what the system should do. Properties serve as the bridge between
human-readable specifications and machine-verifiable correctness
guarantees.*

### Property 1: Yes/no detection is total and word-boundary correct

For all strings, `isYesNoQuestion` returns a boolean without throwing, and
returns `true` exactly when the first word (split on Unicode word
boundaries, case-insensitive, after trimming leading whitespace and
punctuation) is one of the fixed auxiliary words, and `false` for every
other first word, including a first word that merely starts with an
auxiliary's letters (e.g. "island", "dozen").

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 17.1**

### Property 2: Answer_Selector output is always well-formed

For all spirit ids drawn from the catalog, questions, exchange counts,
session statuses and `previousBoardAnswer` values, `selectBoardAnswer`
returns either exactly `"YES"`, exactly `"NO"`, exactly `"GOODBYE"`, or a
string composed only of the letters A-Z and single spaces, with 1 or 2
words and a total length from 1 to 12 characters.

**Validates: Requirements 2.1, 3.1, 3.3, 17.2**

### Property 3: Word_Answer determinism and normalization invariance (YES/NO and words)

For all spirit ids, questions and exchange counts: (a) calling
`selectBoardAnswer` twice with identical inputs yields identical output;
(b) two questions whose `normalizeQuestion` output is identical (for
example, differing only in case, surrounding or repeated whitespace, or
punctuation) yield the same `YES`/`NO` answer for the same spirit and
exchange count, and the same `Answer_Category`/Word_Answer selection index
for a non-yes/no question; (c) the `YES`/`NO` choice always agrees with the
parity of `Answer_Hash(spiritId, normalizeQuestion(question),
exchangeCount)` (even → `YES`, odd → `NO`).

**Validates: Requirements 2.2, 2.3, 3.4, 3.5, 17.4**

### Property 4: No consecutive repeated Word_Answers across a session

For all simulated sequences of open exchanges for one spirit (each
exchange a random question, yes/no or open), replaying them through
`selectBoardAnswer` with each step's `previousBoardAnswer` taken from the
prior step's output: no two *consecutive* Word_Answer outputs are equal.
`YES`, `NO` and `GOODBYE` are exempt and may repeat consecutively, and a
Word_Answer separated from an earlier Word_Answer by at least one `YES`,
`NO` or `GOODBYE` may equal that earlier Word_Answer. The first Word_Answer
of a session with no prior exchange is never constrained.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 17.3**

### Property 5: Closing exchange always answers GOODBYE

For all spirit ids, questions and exchange counts, calling
`selectBoardAnswer` with `isClosingExchange: true` returns exactly
`"GOODBYE"`, regardless of whether the question was a yes/no question and
regardless of `previousBoardAnswer`.

**Validates: Requirements 5.1, 5.3**

### Property 6: Board_Frame round-trips through the Frame_Codec

For all valid `BoardFrame`, `ChunkFrame` and `DoneFrame` values, and for
all ways the encoded bytes of a sequence of such frames are split across
read boundaries, `decodeFrames` applied to the re-assembled stream yields
back the original frames in order, extending the existing frame
round-trip property's generator to include `BoardFrame`.

**Validates: Requirements 6.4, 17.5**

### Property 7: Exactly one Board_Frame precedes the first chunk frame of each segment

For all questions and session states (open, and open-transitioning-to-closing),
the sequence of frames yielded by the ask route's generator contains
exactly one `board` frame before the first `chunk` frame of the reply
segment, and, when the exchange closes the session, exactly one further
`board` frame with `answer: "GOODBYE"` before the first `chunk` frame of
the final segment, which is emitted after the `done` frame.

**Validates: Requirements 6.2, 6.3**

### Property 8: Invalid Board_Frame answers are discarded safely

For all strings that are not exactly `"YES"`, `"NO"`, `"GOODBYE"`, or a
valid Word_Answer shape, the client's board-frame validation rejects the
value, and the reply rendering path behaves as if no Board_Frame had been
received (no Planchette sequence is started, the Poetic_Reveal gate opens
immediately once the first word is complete).

**Validates: Requirements 6.5**

### Property 9: Stream completion without a done frame is always reported as failed

For all sequences of frames (with or without a leading valid `board`
frame, with any number of `chunk` frames) that do not end with a `done`
frame, the client's stream reducer reaches the `"fail"` outcome, and this
does not depend on whether a `board` frame was present.

**Validates: Requirements 6.6**

### Property 10: A Board_Frame after the first chunk frame of the same segment is ignored

Reply-segment case: for all frame sequences in which at least one `chunk`
frame precedes a `board` frame before the `done` frame, the client's
handling of that later `board` frame has no effect on
`LiveExchange.boardAnswer` (it keeps whatever value, including `null`, it
already had).

Final-segment case: for all frame sequences of a closing exchange in which at
least one final `chunk` frame (after the `done` frame) precedes a `board`
frame, that `board` frame has no effect on `StreamState.finalBoardAnswer`.
The same holds for a final-segment `board` frame whose answer is not
`GOODBYE`, and for a `board` frame after a `done` frame without `closing`.

**Validates: Requirements 6.7**

### Property 11: Board_Answer targets are defined and the sequence respects the 8 s cap

For all strings produced by `selectBoardAnswer` (that is `"YES"`, `"NO"`,
`"GOODBYE"`, or any valid Word_Answer shape): (a) every non-space character
`c` satisfies `letterToPosition(c).kind === "slot"`, and for `YES`, `NO` and
`GOODBYE`, `letterToPosition(answer).kind === "slot"`; (b) `buildSequence`
produces a `glide`/`dwell` pair for every non-space character with a `target`
in `BOARD_SLOTS`, and a `wordPause` for every space; and (c) for every
`hesitationMs` sample in range and both values of `reducedMotion`,
`computeSequenceTiming(answer, ...)` returns `totalMs <= 8000`, every returned
`glideMs`, `dwellMs` and `wordPauseMs` is at least its floor (`MIN_GLIDE_MS`,
`MIN_DWELL_MS`, `MIN_WORD_PAUSE_MS`; under Reduced_Motion `glideMs` is `0` and
`dwellMs` and `wordPauseMs` are `REDUCED_DWELL_MS`), and no value is above its
nominal value (`GLIDE_MS`, `DWELL_MS`, `WORD_PAUSE_MS`; `REDUCED_DWELL_MS` under
Reduced_Motion). The last `rest` event of `buildSequence` has `atMs` equal to
`totalMs`.

**Validates: Requirements 7.1, 7.2, 7.3, 8.5, 8.6, 8.11, 8.12, 8.13, 8.14, 8.15, 8.16, 8.17, 17.6, 17.7**

### Property 12: Reveal timing is always bounded and consistent with the formula

For all non-negative integers `n` (word counts) and both values of
`reducedMotion`, `computeRevealTiming(n, reducedMotion)` returns a
`revealIntervalMs` at most `WORD_INTERVAL_MS`, and a `revealDurationMs`
equal to the Requirement 10.3 formula (`0` for `n = 0`,
`WORD_FADE_DURATION_MS` for `n = 1`, and `min(WORD_INTERVAL_MS,
(MAX_REVEAL_DURATION_MS - WORD_FADE_DURATION_MS) / (n - 1)) * (n - 1) +
WORD_FADE_DURATION_MS` for `n > 1`) that never exceeds
`MAX_REVEAL_DURATION_MS`; under `reducedMotion`, `revealDurationMs` never
exceeds `REDUCED_REVEAL_DURATION_MS`.

**Validates: Requirements 8.8, 8.9, 8.10, 10.3, 10.4, 10.7, 17.8**

### Property 13: Poetic_Reveal pacing is independent of chunk arrival timing and never leaks early

For all reply texts and all ways of partitioning that text into a sequence
of chunk frames delivered at arbitrary (fake-timer-controlled) times —
including all chunks arriving at once before the Board_Answer sequence
starts, and including the no-`Board_Frame` case — the resulting sequence of
Reveal_Word start times, recorded under fake timers, is identical across
partitions whenever every Reveal_Word is complete before its scheduled
start time, and no character of the Poetic_Reply is rendered before the
Board_Answer sequence is marked finished (or, when no valid `Board_Frame`
was received, before the first Reveal_Word is complete).

**Validates: Requirements 10.1, 10.2, 10.5, 10.6, 10.8, 10.9, 10.10, 10.13, 17.9**

### Property 14: Cancellation leaves zero pending timers and performs no further effects

For all interleavings of the trigger events start, submit-new-question,
unmount, and hide (route becoming inactive), simulated under fake timers
with a running Board_Answer sequence, Poetic_Reveal, and in-flight stream
request at the time of each trigger: after `TurnScope.cancel()` induced by
that trigger completes, there are zero pending timers, no further timer
callback fires (including a callback registered through `scope.setTimeout`
after the cancel, which is a no-op), no further state update attributable
to the cancelled work occurs, the scope's `signal` is aborted, and (for the
submit and hide-then-show cases) the component is left in, or returns to, the
clean state of Requirement 15.3 without resuming the cancelled sequence or
reveal. A second `cancel()` changes nothing. An abort triggered by the
Seance UI itself is never classified as the Requirement 6.6 failure state.

**Validates: Requirements 9.5, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 17.10**

### Property 15: Recording a Board_Answer round-trips through the Session_Store

For all sessions, questions and Board_Answers, calling `recordExchange`
with that `boardAnswer` and then reading the resulting `Exchange` back
from the session yields an `Exchange.boardAnswer` equal to the value
passed in, while every other field of the `Session` and `Exchange` not
related to this feature is unchanged by the call.

**Validates: Requirements 11.2, 11.6**

### Property 16: The "board spelled" label renders for exactly the Exchanges that have one

For all arrays of `Exchange`-shaped records, some with a non-empty
`boardAnswer` and some with `boardAnswer` absent or empty, rendering each
through `ExchangeCard`/`SpiritLogList` produces, for every Exchange with a
non-empty `boardAnswer`, text content containing `"The board spelled: "`
followed by exactly that `boardAnswer`, and produces no such text and no
thrown error for every Exchange without one.

**Validates: Requirements 11.3, 11.4, 11.5**

### Property 17: Board_Answer computation is provider-independent

For all spirits, questions, exchange counts and session states, and for
any `SpiritProvider` implementation substituted for the active one
(scripted or a stand-in network-like provider), the `Board_Answer` computed
and streamed by the ask route equals `selectBoardAnswer` applied to the
same inputs, independent of which provider produced the Poetic_Reply text.

**Validates: Requirements 12.2, 12.3**

### Property 18: Finished Board_Answer is exposed to the accessible live region

For all Board_Answers produced by `selectBoardAnswer`, once the
Board_Answer sequence is marked finished, the live region's accessible text
contains that Board_Answer exactly once.

**Validates: Requirements 14.1**

### Property 19: Skip finishes cleanly, once, and without aborting

For all Board_Answers, replies and Skip times (during the sequence, during
the reveal, or when nothing is running), simulated under fake timers:
(a) after `skip()`, no Planchette timer and no Reveal_Timer scheduled before
the Skip fires; (b) the final state (Planchette resting on the final target,
Board_Answer marked finished, all received Reveal_Words displayed, the
GOODBYE drift-off started when the answer is `GOODBYE`) equals the state
after a natural finish; (c) the actuator receives at most one `moveTo` (with
duration `0`) and at most one `glow` from the Skip; (d) the scope's `signal`
is not aborted and the stream continues, with Reveal_Words that become
complete after the Skip displayed immediately; (e) a second `skip()` changes
nothing; and (f) a Skip when no sequence or reveal is active changes
nothing.

**Validates: Requirements 15.9, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.14, 16.15, 16.16, 17.11**

## Error Handling

- **Malformed `board` frame on the wire** (wrong shape, non-string
  `answer`, or an `answer` failing `isValidBoardAnswer`): the client
  discards it (Property 8 / Requirement 6.5) rather than throwing;
  `decodeFrames` itself still only throws on malformed JSON, matching
  today's behavior for any frame type, which the existing stream-failure
  path (Requirement 6.6, unchanged) already turns into the generic error
  state.
- **Stream ends without a `done` frame**: unchanged existing path in
  `seance-client.tsx` (`if (!done) throw ...` → `dispatch({ type: "fail"
  })` → `GENERIC_ERROR`), now also exercised when a valid `board` frame
  was seen (Property 9).
- **Abort during a Board_Answer sequence or Poetic_Reveal**: `scope.cancel()`
  (Property 14) clears the timers and aborts the request in one call. An abort
  is distinguished from a genuine stream failure by `scope.cancelled` (and
  `AbortError`), so `setError` never runs for it.
- **Legacy `Exchange` with no `boardAnswer`** (recorded before this
  feature shipped): treated as `boardAnswer: undefined`, rendered without
  the label and without throwing (Property 16 / Requirement 11.5); the
  session store's `Exchange` type marks the field optional so existing
  in-memory/test fixtures remain valid without modification.
- **Spirit id with no `ANSWER_LISTS` entry** (should not happen given the
  fixed catalog, but defensive): `selectBoardAnswer` falls back to the
  `generic` category of the same spirit, and, if that is also empty,
  throwing is avoided by falling back to a small fixed built-in list so
  the function remains total per Property 2 rather than crashing a
  request.
- **`Answer_Hash` collisions / `% list.length` producing the same index as
  `previousBoardAnswer` after the wrap-around step**: only possible when a
  category list has exactly 1 entry; `ANSWER_LISTS` is constructed with
  ≥4 entries per spirit per category specifically so the wrap-around in
  Requirement 4.2 always has a distinct entry to land on, which is checked
  by Property 4 against the real `ANSWER_LISTS` data, not just synthetic
  lists.
- **Skip after the sequence already finished, or twice**: a no-op by the
  `skipped`/`finished` flags (Property 19). A skip on a scope that was already
  cancelled does nothing, because `TurnScope.skip()` is a no-op once
  `cancelled` is true.
- **Late or misrouted `board` frame** (a `board` frame after the first chunk
  frame of its segment, a second `board` frame in the same segment, a
  final-segment `board` frame that is not `GOODBYE`, or a `board` frame after
  a `done` frame without `closing`): dropped by `ask()` routing and the
  reducer guards; no error is raised (Property 10 / Requirement 6.7).
- **Late timer registration**: calling `scope.setTimeout` on a cancelled scope
  returns `-1` and schedules nothing, so a late async caller cannot leave a
  timer behind (Property 14).
- **Out-of-range Board_Answer reaching `computeSequenceTiming`**: if the floors
  would still exceed 8000 ms, the Hesitation is reduced toward 0. Such answers
  are rejected earlier by `isValidBoardAnswer`.
- **Missing Planchette target**: if `letterToPosition(target).kind !== "slot"`,
  the driver skips that event's movement and logs nothing user-visible. The
  sequence still reaches `rest`, so the reveal gate opens.
- **Route-level errors** (invalid session, bad JSON body, question too
  long/empty): all unchanged from the current `app/api/ask/route.ts`;
  `selectBoardAnswer` is only invoked after those existing checks pass, so
  no new error branch is introduced at the route boundary.

## Testing Strategy

**Unit and integration tests** (Vitest):

- `lib/board/answer.test.ts` — representative examples for
  `isYesNoQuestion` (each auxiliary word, a confusable non-auxiliary word,
  empty/whitespace/punctuation/emoji strings), `normalizeQuestion` examples,
  and `matchAnswerCategory` fallback-to-generic example.
- `lib/board/answer-lists.test.ts` — fixed-data checks: every spirit has
  ≥4 entries per category (Requirement 3.2), every entry matches the
  Word_Answer shape (Requirement 3.3), and at least one entry per spirit is
  absent from every other spirit's lists (Requirement 3.6).
- `lib/board/sequence.test.ts` — example tests for the 3 fixed
  `YES`/`NO`/`GOODBYE` single-target cases (Requirement 7.3) and the
  wrap-around case from Requirement 4.2 (previous answer is the list's last
  entry).
- `lib/board/timing.test.ts` — example assertions for every fixed constant
  value (`GLIDE_MS === 900`, `DWELL_MS === 700`, `WORD_PAUSE_MS === 1100`,
  `HESITATION_MIN_MS === 600`, `HESITATION_MAX_MS === 1200`,
  `MIN_GLIDE_MS === 250`, `MIN_DWELL_MS === 200`, `MIN_WORD_PAUSE_MS === 300`,
  `BOARD_ANSWER_MAX_MS === 8000`, `REDUCED_DWELL_MS === 150` and `<= 200`,
  `WORD_INTERVAL_MS === 280`, `WORD_FADE_DURATION_MS === 600`,
  `MAX_REVEAL_DURATION_MS === 8000`, `REDUCED_REVEAL_DURATION_MS === 500` and
  `<= 1000`, `BOARD_FADE_MS === 3000`, `GOODBYE_HOLD_MS === 1050`), plus worked
  examples of `computeSequenceTiming` from the table in "Board_Timing: hard 8 s
  cap" (4 letters nominal 7600 ms, 12 letters scaled, two words 11 letters,
  reduced motion).
- `lib/board/turn-scope.test.ts` — unit tests with fake timers: timers fire
  when not cancelled; `clearTimers()` stops all registered timers; `cancel()`
  clears timers and aborts `signal`; `cancel()` twice is a no-op;
  `setTimeout` after `cancel()` registers nothing; `skip()` clears timers,
  notifies `onSkip` listeners once, does not abort; a second `skip()` does not
  notify again; `onSkip`'s returned function unsubscribes.
- Skip wiring example tests (`components/seance/ouija-board.test.tsx`): a click
  on the Board surface, the "Skip" button and Escape each call `turn.skip()`
  while active, and do nothing when idle; the Skip button is absent when idle
  and keyboard reachable when active; after a Skip with a mock actuator, at
  most one `moveTo` (duration `0`) and one `glow` are reported.
- Driver event mapping test with a mock actuator: `hesitate`, `glide`
  (`moveTo` with `durationMs`), `dwell` (`glow` with `durationMs`), `wordPause`
  (no call) and `rest` (`onFinished`, then `driftOff` after `GOODBYE_HOLD_MS`
  for `GOODBYE`).
- `lib/board/layout.test.ts` is unchanged and must still pass.
- `lib/session/store.boardAnswer.test.ts` — the 50-exchange-cap integration
  example from Requirement 4.6 (fill to the cap, add one more, confirm
  `previousBoardAnswer` lookup reflects the true latest exchange).
- `components/seance/ouija-board.test.tsx` / driver test — mock-actuator
  interaction test asserting `moveTo` is only ever called with
  Board_Answer-derived targets, never per reply character (Requirement
  7.4), and that reduced motion uses the static-highlight animation branch
  rather than the pulsing one (Requirement 13.3).
- `lib/contrast.test.ts` (extended) — add the "board spelled" label's
  foreground/background token pairing to the existing contrast assertions
  (Requirement 14.2), following the file's existing pattern.
- A focused unit test for Requirement 10.12's ordering (`done` received
  before the Board_Answer sequence finishes ⇒ Exchange recorded
  immediately, display still withheld).
- Accessibility/keyboard reachability (Requirement 14.3) verified with a
  `@testing-library/user-event` interaction test tabbing through controls
  while a sequence runs.
- Zero-env-var smoke check (Requirement 12.3), extending the existing ask
  route integration test to assert a `board` frame is present.

**Property-based tests** (Vitest + fast-check, ≥100 runs per property,
each file tagged with its design property number and text per the format
below):

- `lib/board/answer.yesno.property.test.ts` → Property 1
- `lib/board/answer.shape.property.test.ts` → Property 2
- `lib/board/answer.determinism.property.test.ts` → Property 3
- `lib/board/answer.norepeat.property.test.ts` → Property 4 (simulates
  session sequences with a hand-rolled fake-session reducer, no real
  `SessionStore` needed since `selectBoardAnswer` is pure)
- `lib/board/answer.goodbye.property.test.ts` → Property 5
- `lib/stream/frames.roundtrip.test.ts` (extended generator) → Property 6
- `app/api/ask/route.boardframe.property.test.ts` → Property 7
- `lib/board/answer.validation.property.test.ts` → Property 8
- `lib/stream/live-exchange.failstate.property.test.ts` → Property 9
- `lib/stream/live-exchange.ignorelate.property.test.ts` → Property 10 (reply-segment and final-segment cases)
- `lib/board/sequence.targets.property.test.ts` → Property 11 (targets and 8 s cap)
- `lib/board/timing.reveal.property.test.ts` → Property 12
- `components/seance/poetic-reveal.pacing.property.test.ts` (fake timers)
  → Property 13
- `components/seance/seance-client.cancellation.property.test.ts` (fake
  timers, using `TurnScope`) → Property 14
- `lib/session/store.boardanswer.property.test.ts` → Property 15
- `components/seance/exchange-card.label.property.test.ts` → Property 16
- `app/api/ask/route.provider.property.test.ts` → Property 17
- `components/seance/board.liveregion.property.test.ts` → Property 18
- `components/seance/board.skip.property.test.ts` (fake timers) → Property 19

Each property test is tagged in a leading comment, e.g.:

```ts
// Feature: ouija-board-behavior, Property 4: No consecutive repeated Word_Answers across a session
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 17.3**
```

Unit tests cover the fixed, finite data (the catalog, the constants) and
specific wiring/ordering scenarios; property tests cover the universal
behaviors (determinism, totality, timing bounds, no-repeat, pacing
independence, cancellation) across randomized inputs, consistent with the
project's existing split seen in `lib/board/atmosphere.test.ts` (example +
property tests side by side) and `lib/stream/frames.roundtrip.test.ts`.
