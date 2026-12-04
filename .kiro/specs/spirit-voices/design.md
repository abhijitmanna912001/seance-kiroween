# Design Document: spirit-voices

Requirements: `requirements.md` (approved). This document covers all three groups and the decisions Requirements 10 and 12 asked for. Nothing has been changed in the code yet.

## 0. Decisions at a glance

| Topic | Decision |
| --- | --- |
| Group 2 route | **Route A: keep the stream protocol, stop rendering the paragraph.** The server, `frames.ts`, chunker, pacing, provider, session store and reducer are untouched. The client ignores `chunk` frames. |
| Farewell | The closing `finalMessage` is no longer shown. A fixed plain line, `The séance has ended.`, appears next to "Choose another spirit" and is announced in the live region. The stored `finalMessage` is unchanged, so nothing needs shortening. |
| Yes/no in `own-name`, `stay` | Coin flip (hash). No extra rules. |
| Palette | `--primary` stays violet, darker and desaturated. A new `--ember` token (deep red) carries red accents: glow tint, vignette shade, low-veil meter, the latest board-word border. `--destructive` stays as the text-safe red. |
| Stage band | Measured in the browser (section 1). No single hard-edged element matches 136 to 1222 px. The lift comes from two stacked glow layers plus a translucent log panel. All three are fixed. |
| Fog | Lowered in CSS and components. `lib/board/atmosphere.ts` is untouched. |
| Category order, `name` removed from `person`, own-name exempt from no-repeat | As approved. |

## 1. The lighter band: measurement report (Requirement 12)

Method: the dev server already running on `localhost:3000`, Playwright at 1440 x 900, a Morwenna session with two answered questions (veil 80). For every painted element I read `getBoundingClientRect` and the computed `background`, `opacity` and `backdrop-filter`. I then hid layers one at a time and sampled the screenshot with `sharp` (luma = 0.2126 R + 0.7152 G + 0.0722 B on sRGB 0 to 255, not OKLCH L). Screenshots are in `.kiro/specs/spirit-voices/` (`band-before.png`, `band-before-log.png`, `ablate-*.png`).

**Result.** No element has a box from about 136 to 1222 px. The hit-test stack at x=136 and x=1222 contains only the layout wrappers, the cards and `body`. Nothing translucent paints over the cards. The vignette (the only layer above them) is black at alpha 0.076, which darkens. The "over the cards" hypothesis is ruled out.

What does lift the page:

| Layer | Box (x1 to x2, y1 to y2) | Computed paint | Effect |
| --- | --- | --- | --- |
| `VeilAtmosphere` blob 1 (`animate-drift`, `--glow`) | -360 to 792, -229 to 491 | radial `lab(72 30 -52)` to transparent, opacity 0.25 | lifts the top-left: luma 17 to 50 at (136, 130) with it, vs 8 without |
| `VeilAtmosphere` blob 2 (`--chart-3`, orange) | 792 to 1800, 495 to 1125 | radial `lab(57 64 90)`, opacity 0.15 | lifts the bottom-right: luma 11 at x=136 rising to 21 at x=1222 on rows y=740 and y=880 |
| `VeilAtmosphere` blob 3 (`--primary`) | 360 to 1080, 300 to 750 | radial, opacity 0.20 | purple core behind the board |
| Fog blob A (`--veil`, `animate-fog`) | -369 to 1791, 442 to 1117 | radial `lab(18 8 -13)`, opacity 0.7 under a 0.26 `fog-layer` | adds about 3 luma across the bottom |
| Fog blob B (`--glow`) | 643 to 1795, -232 to 368 | radial, opacity 0.4 under 0.26 | faint top-right |
| Log panel `section` (`lg:bg-card/40`, `backdrop-blur-sm`) | 869 to 1384, 152 to 600 | `oklab(0.212 …/0.4)`, `blur(8px)` | a flat slab: luma 19.2 inside vs 12.2 just outside, vs 14.7 against a bare page. This is the "lighter panel behind the log" |
| Board `section` (`bg-card/80`), input (`bg-card/50`) | 56 to 829 | translucent card | picks up the blobs, so the cards look grey and uneven |
| `body` | 0 to 1440 | `oklch(0.14 0.02 300)` = `lab(2.36 1.83 -3.49)` | flat luma 8.3 when both background layers are hidden |

Ablation on row y=740 (luma at x=136 / 700 / 1222): baseline 11.2 / 14.4 / 21.2. Without `VeilAtmosphere`: 11.3 / 13.7 / 11.4 (flat). Without the fog: 8.3 / 8.4 / 18.5. Without both: 8.3 everywhere. So the left-to-right ramp whose ends sit at about 136 and 1222 px is the `VeilAtmosphere` orange blob, with the fog adding to the left and middle. I believe that ramp is what the 136 to 1222 figure describes. I could not reproduce a hard-edged band of that width, and I say so rather than claim a match.

**Fix (each addresses a measured cause):**

1. `VeilAtmosphere`: blob opacities 25 / 15 / 20 become 10 / 6 / 8. Blob 2 draws from `--ember` instead of `--chart-3`, so the corner glow is a dull red, not orange.
2. `SeanceAtmosphere` fog blobs: 70 and 40 become 30 and 15. The `fog-layer` opacity from `veilAtmosphere` is unchanged (thinner veil still means denser fog).
3. Log panel at `lg`: `bg-card/40 backdrop-blur-sm` becomes `bg-background/60` with no blur. The border and the sticky, self-scrolling behaviour stay. The panel is now never lighter than the page.
4. Board section `bg-card/80` becomes `bg-card`, and the question field `bg-card/50` becomes `bg-card`. Opaque cards stop the glow bleeding into them.

**Acceptance check (Requirement 12.4).** After the fix, repeat the ablation-free sampling on the gap rows y=740 and y=880 at 1440 and 1280 wide, veil 100 and veil 10, convert to OKLCH L with the existing `color-test-helpers`, and require max minus min at most 0.02. If it misses, lower the blob opacities further rather than add a masking layer. Results are recorded in `tasks.md` notes.

## 2. Group 2: dependency report and route (Requirement 10)

### Who depends on the paragraph

| Consumer | Depends on the paragraph? | Evidence |
| --- | --- | --- |
| `lib/stream/frames.ts`, `chunker.ts`, `pacing.ts` | They define it | `chunk` frame, one code point each, about 35 ms apart. Tests: `frames.roundtrip`, `chunker.codepoint`, `chunker.roundtrip` |
| `app/api/ask/route.ts` | Produces it | streams `chunk` frames and uses the end of the stream to run `finishClosing`. Tests: `route.boardframe`, `route.provider` property tests |
| `lib/spirits/engine.ts` | Produces the text | `selectReply`, `matchCategory` (love, death, future, generic). Test: `engine.test.ts`. Not used for the board word. The board word uses `lib/board/answer.ts` and only borrows `stableHash` |
| `lib/provider` | Interface | `reply` and `closing` return `AsyncIterable<string>`. Kept as the extension point |
| `lib/session` | Stores it | `Exchange.reply`, `Session.finalMessage`. `finalMessage !== null` also gates the "Begin a new séance" button (`seance-connected.tsx`). Test: `store.boardanswer.property` |
| `lib/stream/live-exchange.ts` | Accumulates it | `reply-chunk`, `final-chunk`, `LiveExchange.reply`, `finalText`. Tests: `live-exchange.failstate`, `live-exchange.ignorelate` |
| `seance-client.tsx` | Dispatches chunks | `handleFrame` chunk branch. The `done` frame and the end of the stream drive `closed` and the error state. Test: `seance-client.cancellation.property` (uses `lib` only) |
| `board.tsx` | Renders it | `PoeticReveal` for the reply and the final text, `ApparitionText` for a reloaded final text, the `replyDone` gate that holds GOODBYE back |
| `exchange-card.tsx`, `live-exchange-row.tsx`, `spirit-log-list.tsx` | Render it | `reply` paragraph and the "board spelled" line |
| `lib/board/reveal.ts`, `reveal-schedule.ts`, `timing.ts` (reveal constants) | Pacing for the reveal | tests: `poetic-reveal.pacing.property`, `timing.reveal.property`, `reveal-schedule.test`, `board.skip.property`. These import `lib` only, never the component |
| `lib/sound/engine.ts` | **No speaking voice exists** | there is no voice tied to the text |
| Dead-air duck (`syncDeadAir`) | **No** | keyed to `hesitation` voices from the board sequence, and to skip and cancel. Chunks play no part |
| Word tick (`playWordTick`, `word` event) | **Yes, the only sound tied to it** | fired by `PoeticReveal.onWordRevealed` through `useSoundEngineEvents`. It is optional, off the hot path, and tested at the engine level (`engine.test`, `engine.property.test`, `use-sound-engine-events.test`) |

### Choice: Route A

Requirement 10.4 says to keep the protocol when the sound engine or any test depends on chunk frames. Several tests do, and the word tick does. Removing end to end would touch 10 or more files and about 8 test files in one change, with no visible gain for the user. Route A:

- **Server:** no change. The route still streams `chunk` frames. The stream stays open about 3 to 4 seconds after the board answer is chosen, as today, so the existing closing flow (`finishClosing` at stream end, status `closed`) is unchanged.
- **Client:** `handleFrame` ignores `chunk` frames and does not dispatch them. This also removes up to 200 context re-renders per question that the reveal used to cause. The reducer keeps its `reply-chunk` and `final-chunk` actions, so its tests pass unchanged. In production they are never dispatched, so `LiveExchange.reply` stays `""`.
- **UI:** `PoeticReveal` and `ApparitionText` are deleted (no importers remain after `board.tsx` changes; confirmed by `grep` in the first task). Nothing renders `reply`, `finalText` or `Exchange.reply`.
- **Kept, dormant:** `lib/board/reveal*.ts`, the reveal constants in `timing.ts`, `playWordTick` and the `word` event. They stay tested and unused. The word tick therefore stops playing. This is the cost of Route A and is recorded in the amended sound spec. A later "Route B" cleanup can remove the dormant code and the protocol together.
- **`done` frame:** unchanged. It still carries the exchange id, the veil value and `closing`. A stream that ends without `done` still shows the existing error.

## 3. Group 1: answers

### 3.1 Pipeline

```
question
  -> normalizeQuestion   trim, lowercase, strip \p{P}\p{S}, collapse spaces   (existing)
  -> normalizeSlang      token map: u->you, ur->your, r->are, wat->what, y->why   (new)
  -> isNormalizedYesNo   (existing, now sees "are you there" for "r u there")
  -> matchAnswerCategory first match in CATEGORY_ORDER   (new patterns first)
  -> select
```

`normalizeSlang(text)` splits on single spaces, maps whole tokens through a `Map`, and joins. It is idempotent because no output is a key. It sits in `lib/board/answer.ts` next to `normalizeQuestion`, and `normalizeQuestion` calls it last, so every consumer (hash, yes/no, category) sees the same text.

Side effect: questions that contain a slang token now hash differently than before, so their answers change. Questions without slang hash exactly as before.

### 3.2 Categories and patterns

`AnswerCategory` becomes the 12-member union. Patterns run on the normalized text, so there is no punctuation and everything is lowercase. `\b` is a word boundary.

| Order | Category | Pattern (whole words only) |
| --- | --- | --- |
| 1 | `harm` | `kill`, `kills`, `killed`, `killing`, `die`, `dies`, `died`, `dying`, `death`, `dead`, `murder`, `murders`, `murdered`, `hurt`, `hurts`, `harm`, `harms`, `end me` |
| 2 | `presence` | `is anyone there`, `are there any ghosts`, `is there a ghost`, `is there a spirit`, `are you here`, `do you believe in ghosts`, and the word `anyone` |
| 3 | `escape` | `leave`, `leaving`, `escape`, `escaping`, `let me go`, `quit`, `quitting`, `stop`, `stopping` |
| 4 | `own-name` | `your name`, `who are you`, `name of the ghost`, `name of the spirit`, `name of ghost`, `name of spirit` |
| 5 | `why` | the first word is `why` (`^why\b`) |
| 6 | `how` | the first word is `how` (`^how\b`) |
| 7 | `stay` | `stay`, `staying` |
| 8 | `warning` | existing |
| 9 | `place` | existing |
| 10 | `time` | existing |
| 11 | `person` | existing minus `name`: `who`, `whos`, `person`, `someone` |
| 12 | `generic` | no match |

Word forms (Requirement 2.7): inflections of `kill`, `die`, `murder`, `hurt` and `harm` are included. `leaves`, `left` and `stays` are not, because the approved list did not name them. Tests pin these.

Worked cases, all after normalization:

| Question | Normalized | yes/no | Category | Answer |
| --- | --- | --- | --- | --- |
| How will you kill me? | `how will you kill me` | no | `harm` | entry of `harm` |
| are there any ghosts? | `are there any ghosts` | yes | `presence` | `YES` |
| do u believe in ghosts? | `do you believe in ghosts` | yes | `presence` | `YES` |
| what's ur name? | `whats your name` | no | `own-name` | `MORWENNA` / `AMBROSE` / `LUCINDA` |
| What is the name of the ghost? | `what is the name of the ghost` | no | `own-name` | spirit name |
| Will you make me leave the game? | `will you make me leave the game` | yes | `escape` | `NO` |
| Can I leave? | `can i leave` | yes | `escape` | `NO` |
| Why me? | `why me` | no | `why` | entry of `why` |

### 3.3 Selection

```ts
const OVERRIDE: Partial<Record<AnswerCategory, "YES" | "NO">> = {
  presence: "YES",
  harm: "YES",
  escape: "NO",
}

export function selectBoardAnswer(input) {
  if (input.isClosingExchange) return "GOODBYE"
  const normalized = normalizeQuestion(input.question)
  const hash = stableHash(`${input.spiritId}\u0000${normalized}\u0000${input.exchangeCount}`)
  const category = matchAnswerCategory(normalized)
  if (isNormalizedYesNo(normalized)) {
    return OVERRIDE[category] ?? (hash % 2 === 0 ? "YES" : "NO")
  }
  const list = listsFor(input.spiritId)[category]
  let index = hash % list.length
  if (list.length > 1 && list[index] === input.previousBoardAnswer) {
    index = (index + 1) % list.length
  }
  return list[index]
}
```

- The hash input format is unchanged.
- The `list.length > 1` guard is the own-name exemption (Requirement 4.3). Every other list has at least 8 entries, so the no-repeat rule always has somewhere to go.
- `listsFor` keeps `Object.hasOwn` and the Morwenna fallback.
- `own-name` lists are built from the catalog: `[name.split(" ")[0].toUpperCase()]` for each spirit in `SPIRITS`. They are not typed twice, and a test asserts the literals.
- `isValidBoardAnswer` and `BOARD_SPELLED_PREFIX` are unchanged. The prefix is now used only for assistive text.

### 3.4 Answer lists

Written to the approved tone. Each entry is one or two words, A to Z, at most 12 characters, never `YES`, `NO` or `GOODBYE`. Each non-generic list has 8 entries and `generic` has 10. A test checks all of this, so a typo fails the suite. Entries repeat across spirits only where noted by the test of at least 3 unique entries per list.

**Morwenna** (drowned witch)

| Category | Entries |
| --- | --- |
| harm | DROWNING, SALT WATER, THE TIDE, HELD UNDER, SEA TAKES, TONIGHT, COLD DEPTHS, LUNGS FULL |
| presence | NEAR, WATCHING, LISTENING, BENEATH, CLOSER, ALL AROUND, BEHIND YOU, UNDERFOOT |
| escape | NEVER, TOO LATE, NO SHORE, SINK FIRST, BOUND, NO ESCAPE, SALT HOLDS, NOT YET |
| why | YOU CALLED, SEA WANTS, HUNGER, SALT BLOOD, DEBT, SPITE, THE CURSE, CHOSEN |
| how | BY WATER, SLOWLY, SALT LUNGS, COLD HANDS, UNDERTOW, BY MOONLIGHT, IN SILENCE, DOWNWARD |
| stay | STAY, DROWN HERE, WITH ME, NEVER GO, LINGER, SIT STILL, BE QUIET, STAY DOWN |
| warning | BEWARE, TURN BACK, STAY ASHORE, RISING TIDE, NOT ALONE, RUN, LOOK AWAY, WAKE UP |
| place | THE DEEP, THE SHORE, SEA CAVE, THE WRECK, UNDER STONE, THE REEF, THE WELL, THE CLIFF |
| time | LOW TIDE, HIGH TIDE, MOONRISE, SLACK WATER, MIDNIGHT, NEXT TIDE, SOON, DROWNED HOUR |
| person | THE DROWNED, A SAILOR, A SIREN, THE MOON, A STRANGER, YOUR MOTHER, THE WITCH, NOBODY |
| generic | SALT, HUSH, FOAM, TIDE KNOWS, DEEPER, BONES, LISTEN, COLD, SINK, WAVES |
| own-name | MORWENNA |

**Ambrose** (Victorian undertaker)

| Category | Entries |
| --- | --- |
| harm | THE ROPE, POISON, SLOWLY, SMOTHERED, LAUDANUM, THE STAIRS, COLD HANDS, THE BLADE |
| presence | HERE, CLOSE, THE MOURNERS, WATCHING, BESIDE YOU, ABOVE, WITHIN, THE DEAD |
| escape | NO EXIT, SEALED, NEVER, THE LID, TOO LATE, NAILED SHUT, NO LEAVING, DOORS LOCKED |
| why | DEBT OWED, YOUR SINS, UNPAID, THE WILL, GRIEF, FOR PROFIT, CONTRACT, REGRET |
| how | QUIETLY, IN SLEEP, BY CANDLE, WITH CARE, POLITELY, A STAIRCASE, BY MORNING, COLD IRON |
| stay | STAY, REMAIN, SIT DOWN, BE PATIENT, ONE MORE, NO HURRY, STAY AWHILE, DO STAY |
| warning | BE WARNED, MIND STAIRS, LEAVE NOW, THE GRAVE, FOUL AIR, DEAD CANDLE, BLACK CRAPE, NOT SAFE |
| place | THE CRYPT, THE PARLOUR, THE CHAPEL, THE HEARSE, A COFFIN, THE CELLAR, THE MORGUE, THE ATTIC |
| time | MIDNIGHT, AFTER DUSK, THE WAKE, AT DAWN, NOT LONG, SOON, LAST RITES, THE VIGIL |
| person | THE WIDOW, A MOURNER, THE CLIENT, A STRANGER, THE DECEASED, THE BEARER, THE CORPSE, YOUR FATHER |
| generic | ASHES, CRAPE, ALAS, DUST, WORMS, MOURNING, EMBALMED, THE VEIL, SHROUD, SILENCE |
| own-name | AMBROSE |

**Lucinda** (1920s jazz singer)

| Category | Entries |
| --- | --- |
| harm | A BULLET, BAD GIN, SMOKE, FIRE, GAS LAMP, ONE SHOT, LAST NOTE, THE RAZOR |
| presence | HERE, RIGHT HERE, FRONT ROW, NEXT ROOM, LISTENING, WATCHING, THE AUDIENCE, SPOTLIGHT |
| escape | NOT TONIGHT, LOCKED UP, NO CURTAIN, STAY PUT, NO WAY, DANCE FIRST, LAST DANCE, NEVER |
| why | THE SONG, JEALOUSY, LOVE GONE, FOR FUN, REVENGE, MY STAGE, ENCORE, BETRAYAL |
| how | IN RHYTHM, SOFTLY, HIGH NOTE, WITH SMOKE, BY SPOTLIGHT, ON BEAT, IN TUNE, TO JAZZ |
| stay | STAY, ONE MORE, STAY LATE, STAY SWEET, STAY SEATED, HOLD STILL, DONT LEAVE, LINGER |
| warning | WATCH OUT, GET OUT, TROUBLE, SOUR NOTE, TRAP DOOR, COPS, BAD LUCK, WRONG SONG |
| place | BACKSTAGE, THE STAGE, THE CLUB, THE BALCONY, THE BAR, THE ALLEY, THE PIANO, THE WINGS |
| time | TOO SOON, LAST CALL, AFTER NINE, THREE AM, CLOSING TIME, LAST SET, DAWN, FINAL ACT |
| person | THE BAND, A SINGER, THE PIANIST, SOME FELLA, THE BOUNCER, A GANGSTER, THE DEALER, THE DRUMMER |
| generic | JAZZ, BLUES, GIN, MUTE, TORCH SONG, VELVET, STATIC, LAST DRINK, ECHO, DIM LIGHTS |
| own-name | LUCINDA |

Old entries dropped as filler: INDEED, QUITE SO, PERHAPS, MOST PROPER, HONEY, SUGAR, DARLING, HEE HEE, SING IT, REGRETTABLY.

### 3.5 Existing tests this changes

| Test | Change |
| --- | --- |
| `answer-lists.test.ts` | five categories becomes twelve, 4+ becomes 8+ (10+ generic), `own-name` has one entry |
| `answer.yesno.property.test.ts` | the hash rule holds only outside presence, escape and harm. Generators avoid those phrases, and new properties cover the overrides |
| `answer.norepeat.property.test.ts` | exempts `own-name` |
| `answer.shape`, `validation`, `determinism`, `goodbye` | run unchanged on the new lists. Slang-bearing inputs are added to their generators |

## 4. Group 2: UI design

### 4.1 The Spirit Log entry

`ExchangeCard` loses the `reply` prop and the label line. New shape:

```
You asked
How will you kill me?

Morwenna Ashgrove            <- heading font, existing glow
┌──────────────────────┐
│   D R O W N I N G    │    <- the Board_Word
└──────────────────────┘
```

- `ExchangeCard` props: `question`, `spiritName`, `boardAnswer?`, `inProgress?`, `latest?`, `className?`.
- The Board_Word is `<p data-board-word>` with a visually hidden prefix: `<span class="sr-only">The board spelled: </span>DROWNING`. Size `text-3xl` (large), `font-heading`, `uppercase`, `tracking-[0.3em]` (CSS letter-spacing, so the word is one text node and is read as a word), a trailing `-mr-[0.3em]` to cancel the extra space after the last letter, `text-foreground`, `[text-shadow:0_0_18px_var(--ember)]`. It sits in a plate: `rounded-md border px-4 py-2`. The question is `text-sm`, the spirit name `text-sm`, so the word is clearly dominant.
- Border colour: `border-border` for older entries, `border-ember` for the latest. Accent only, never `--primary`.
- Legacy exchange with no `boardAnswer`: no plate, no error.
- `inProgress` keeps `border-primary` replaced by `border-ember/60` on the card (red accent, low area).

**Latest and not-yet-spelled.** Two data attributes on the log wrapper in `SpiritLogShell`: `data-live="true|false"` (a live row is showing) and `data-pending="true|false"` (the current question's word has been chosen but the planchette has not finished). In `globals.css`:

```css
[data-pending="true"] [data-board-word][data-latest="live"] { visibility: hidden; }
[data-pending="true"][data-live="false"] [data-board-word][data-latest="recorded"] { visibility: hidden; }
```

`visibility: hidden` keeps the card height stable and hides the word from assistive technology too, so the log never spoils the answer. `latest` is `live` for the live row and `recorded` for the first item of `SpiritLogList`, and the CSS decides which one is the real latest. The border colour uses the same pair (`group` variants on the wrapper).

### 4.2 Turn progress and the live region

`Board` today keeps `Progress` with four flags. Three of them (`replyDone`, `finalDone`, and the reveal gates) disappear with the reveal. The two that remain are needed by the log and the header, so they move up into `SeanceClient`:

```ts
interface TurnProgress {            // keyed by the TurnScope object, so a new turn starts clean
  turn: TurnScope | null
  replyAnswer: "none" | "spelling" | "done"
  goodbyeDone: boolean
}
```

- `none` becomes `spelling` when an accepted `board` frame arrives before `done`.
- `spelling` becomes `done` when `OuijaBoard.onSequenceFinished` fires for the reply (normal end, Skip), or when the stream fails.
- `goodbyeDone` becomes true when the GOODBYE sequence finishes.
- It is derived as `progress.turn === turn ? progress : NONE`, so there is no set-state-in-render and no effect. All three values reach the tree through `SeanceStreamContext` (new fields `answerPhase`, `goodbyeDone`, `markAnswerFinished`). `pending` is `answerPhase === "spelling"`.

`Board` changes:

- `finalAnswerReleased = answerPhase === "done" ? finalAnswer : null`. The GOODBYE sequence waits for the reply sequence, as before, but no longer for a reveal.
- No `PoeticReveal`, no `ApparitionText`, no `replyDone`. `active` is `sequenceActive` only, so Skip is shown only while the planchette moves.
- The live region keeps `aria-live="polite"`. It renders `The board spelled: <ANSWER>` once the sequence finishes, with the visually hidden class (`sr-only`), for the reply and again for GOODBYE. It is not `display: none` and not `aria-hidden`.
- When `farewell` is true (below) it renders `The séance has ended.` as one more sr-only paragraph. Adding that paragraph is what triggers the announcement.
- "The board waits in silence." stays as the idle text and is hidden once an answer exists.

### 4.3 Farewell line

New pure module `lib/board/farewell.ts`:

```ts
export const FAREWELL_TEXT = "The séance has ended."
export function farewellVisible(input: {
  sessionStatus: SessionStatus   // live status, with the client override
  initialStatus: SessionStatus   // status at page load
  goodbyeDone: boolean
}): boolean {
  if (input.sessionStatus === "open") return false
  return input.initialStatus !== "open" || input.goodbyeDone
}
```

A reload of an ended session shows it at once. A live closing shows it only after GOODBYE has been spelled, so it does not appear while the planchette is still moving.

Placement: it must sit next to "Choose another spirit" but needs the client context, which lives below `SeanceSession`. The header is therefore extracted into `components/seance/seance-header.tsx` (Server Component, takes an optional `status` slot). `app/seance/page.tsx` renders it in the Suspense fallback with no status, and `SeanceSession` renders it inside `SeanceClient` with `<SeanceStatusLine />` (client, reads the context). The layout is identical, so there is no shift when the session resolves. The status text is `text-sm text-muted-foreground` with a Phosphor icon, plain and not in the spirit's voice. The visible line is not a live region, so it is not read twice. The live region carries the announcement.

`ConnectedNewSeanceButton` keeps its current gate (`closed` or a stored `finalMessage`). That behaviour is unchanged.

### 4.4 Route and reducer

`seance-client.tsx`: the `chunk` branch in `handleFrame` becomes a no-op with a comment pointing to this section. Everything else (board, done, abort, refresh, closing) is unchanged, plus the three calls into `TurnProgress`. `live-exchange.ts` is untouched.

## 5. Group 3: darker theme

### 5.1 Tokens (`.dark` block, `oklch(L C H)` so the existing contrast tests still parse them)

| Token | Now | New | Why |
| --- | --- | --- | --- |
| `--background` | `0.14 0.02 300` | `0.09 0.008 300` | near-black (R13.1) |
| `--card`, `--popover`, `--sidebar` | `0.212 0.019 322` | `0.125 0.012 305` | much darker, 0.035 above the page so cards stay visible (R13.2) |
| `--muted`, `--accent`, `--sidebar-accent` | `0.263 0.024 320` | `0.17 0.012 305` | darker, still above the card |
| `--secondary` | `0.274 0.006 286` | `0.18 0.01 300` | same |
| `--muted-foreground` | `0.74 0.03 310` | `0.70 0.025 310` | still AA on the darker surfaces |
| `--border`, `--sidebar-border` | `oklch(1 0 0 / 10%)` | `oklch(1 0 0 / 6%)` | subtler (R13.4) |
| `--input` | `oklch(1 0 0 / 15%)` | `oklch(1 0 0 / 9%)` | |
| `--primary` | `0.45 0.23 293` | `0.40 0.12 292` | violet, darker and desaturated |
| `--ring` | `0.78 0.14 295` | `0.76 0.10 295` | focus ring stays above 9:1 on card and page |
| `--glow` | `0.78 0.16 295` | `0.70 0.10 295` | softer violet for text-shadows and the calm glow |
| `--veil` | `0.30 0.04 300` | `0.20 0.03 300` | darker meter track and fog |
| `--ember` (new) | none | `0.52 0.19 27` | deep red accent. Not used for text |
| `--haunt-shade` | `0.05 0 0` | `0.08 0.05 25` | the vignette goes blood-black |
| `--destructive` | `0.704 0.191 22` | unchanged | stays the text-safe red (errors, 7:1 on the card) |

`--foreground`, `--card-foreground`, `--primary-foreground` and the chart tokens are unchanged. `:root` (light) is left alone because the theme is forced to dark. `@theme inline` gains `--color-ember: var(--ember)`.

Pre-check of the new values with the same OKLab math the tests use: foreground on card 17.97, card-foreground on card 19.38, muted-foreground on card 7.51 and on background 7.68, muted-foreground on muted 7.11, primary-foreground on primary 8.80, destructive on card 6.99, ring on page 9.38. `--ember` against the card is 3.3:1 and against the page 3.4:1, which clears the 3:1 bar for non-text UI. The glow token is used as text by `text-glow` on the board's decorative spirit name, so a new contrast case checks `--glow` on `--card`.

### 5.2 Red that grows with the veil

- **Glow tint.** `.board-candle` mixes `--glow` toward `--ember` (was `--destructive`). `GLOW_TINT_MAX_PCT` in `lib/atmosphere/mapping.ts` goes from 40 to 85, so the board glow is clearly red near veil 0. The contrast test already blends the tinted colour. It reads `ember` instead of `destructive`, and the mapping property test that states the tint literal changes from 40 to 85.
- **Vignette.** The shade token is now `0.08 0.05 25`. The alpha cap (0.22) and the opacity and scale mapping are unchanged, so the red deepens as the vignette tightens and darkens. This amends haunting-atmosphere Requirement 2.3 ("near-neutral"), with the reason recorded.
- **Low-veil meter.** `VeilMeter` sets `--meter-tint` from `veilToIntensity` (0% at veil 100 up to 100% at veil 0). The bar gradient and its glow use `color-mix(in oklab, var(--primary), var(--ember) var(--meter-tint))`, so the bar drifts from violet to red continuously. The existing `thin` state (30 or less) swaps `from-destructive` to `from-ember` and keeps its `veil-thin` overlay.
- **Latest board word border** and the in-progress card border use `--ember` (section 4.1).
- Red is used for accents only. `--primary` stays violet for buttons.

### 5.3 Fog

| Layer | Now | New |
| --- | --- | --- |
| `SeanceAtmosphere` blob A (`--veil`) | `opacity-70` | `opacity-30` |
| `SeanceAtmosphere` blob B (`--glow`) | `opacity-40` | `opacity-15` |
| `VeilAtmosphere` blob 1 / 2 / 3 | 25 / 15 / 20 | 10 / 6 / 8 (blob 2 uses `--ember`) |

`veilAtmosphere` in `lib/board/atmosphere.ts` and its tests are untouched. The "text over the fog at veil 0" test in `lib/contrast.test.ts` hard-codes 0.7 and 0.4 as multipliers. Those are now conservative (the real values are lower), so the test stays as it is and still passes.

### 5.4 Invariants

One `.vignette-layer`, one `haunt-flicker`, `VIGNETTE_ALPHA_CAP` 0.22, the reduced-motion block, `aria-hidden` and `pointer-events: none` on the vignette, and `z-30` on the controls are not touched. The CSS edits are targeted replacements of single declarations in `app/globals.css`. Prettier is not run on it, and `git diff app/globals.css` is checked after each edit.

## 6. Files

**Changed:** `lib/board/answer.ts`, `lib/board/answer-lists.ts`, `lib/atmosphere/mapping.ts` (one constant), `app/globals.css`, `components/seance/{exchange-card,live-exchange-row,spirit-log-list,spirit-log-shell,board,seance-client,seance-stream-context,seance-layout,seance-atmosphere,veil-meter}.tsx`, `components/veil-screen/veil-atmosphere.tsx`, `app/seance/page.tsx`, `components/seance/seance-session.tsx`, `README.md`, the steering docs, and the amended spec documents named in Requirement 11.

**Added:** `lib/board/farewell.ts`, `components/seance/seance-header.tsx`, `components/seance/seance-status-line.tsx`, and the new tests.

**Deleted:** `components/seance/poetic-reveal.tsx`, `components/seance/apparition-text.tsx`.

**Not touched:** `app/api/**`, `lib/stream/**`, `lib/session/**`, `lib/provider/**`, `lib/spirits/**`, `lib/sound/**`, `lib/board/atmosphere.ts`.

## 7. Tests

**Updated:** `answer-lists.test.ts`, `answer.yesno.property.test.ts`, `answer.norepeat.property.test.ts`, `mapping.property.test.ts` and `mapping.test.ts` (tint literal), `lib/atmosphere/contrast.test.ts` (`destructive` becomes `ember`, new glow-on-card case), `lib/contrast.test.ts` (the "board spelled label" rows are renamed to the Board_Word and a Board_Word on card pair is added; thresholds stay at 4.5), `board.liveregion.property.test.ts` (sr-only text, no reply words), `exchange-card.label.property.test.ts` (rewritten for the Board_Word), `board-sound.test.tsx` and `seance-atmosphere.test.tsx` and `haunting-wiring.test.tsx` (only where they assert removed classes or the reveal).

**Unchanged and still valid:** the `lib/stream`, `lib/session`, `lib/spirits`, `lib/sound`, route and `lib/board` timing and reveal tests, because Route A leaves those modules alone.

**New:**
- `lib/board/answer.property.test.ts`: every entry valid; no entry over 12 characters and the size minimums; presence always `YES`; escape always `NO`; harm yes/no always `YES`; own-name equals the spirit name (literals); slang keeps answers valid and normalization is idempotent; invariants (determinism, `GOODBYE` iff closing, no repeat except the exempt cases); category order.
- `lib/board/answer.examples.test.ts`: the eight example questions of Requirement 17, for all three spirits, plus the extra cases.
- `lib/board/farewell.test.ts` and a property test over its three inputs.
- `components/seance/exchange-card.test.tsx`: question, spirit name and word only; no paragraph; no visible "The board spelled"; legacy exchange; the word has the larger size class.
- CSS tests reading the shipped `globals.css`: the dark tokens, the fog opacities, one vignette rule, one flicker keyframes, the reduced-motion list.
- Manual mutation checks on the CSS and wiring after each batch, as `tech.md` describes.

## 8. Risks

- **Band mismatch.** I measured a ramp and a slab, not a hard 136 to 1222 band. If the visual problem remains after the fix, the screenshot method in section 1 isolates the next layer quickly.
- **Pre-hydration spoiler.** `visibility: hidden` depends on `data-pending`, which is client state. On a reload no turn exists, so `pending` is false and stored words show. That is correct. During a turn the first paint of a recorded card can race the flag, so the flag is set in the same render that accepts the `board` frame, before the log refresh can arrive.
- **Dormant code.** The reveal modules and the word tick stay unused. Removal is a separate, protocol-wide change.
- **Stream length.** The server still paces about 100 to 200 frames the client discards. The cost is bandwidth and an open connection for 3 to 4 seconds, both unchanged from today.

## 9. As built: differences from this design (Group 3)

- **The band.** Section 1 measured soft layers and a panel slab at veil 80 to 100. The hard-edged rectangle only appears at a thin veil: `.vignette-layer` is `inset: -50%` with `transform: scale(1 - 0.6 * intensity)`, so below a scale of 0.5 (veil about 16 or less) its box is smaller than the screen and nothing is drawn outside it. Measured: 58 to 1382 by 36 to 864 at veil 10, and 144 to 1296 by 90 to 810 at veil 0, at 1440x900. The fix is in section 5.4's spirit: the box is never scaled (`inset: 0`) and the tighter look comes from the gradient radius, a registered `@property --haunt-vignette-scale` that still eases. See `tasks.md` task 16.4.
- **Blobs.** Dimming alone was not enough on a near-black page, so the glow blobs moved inside the viewport, clear of the edges and of the board/meter gap (section 5.3 lists the opacities, which hold).
- **Tokens.** As section 5.1, except `--haunt-shade` is `oklch(0.06 0.04 25)` and `--veil` is `oklch(0.24 0.03 300)`. The shade must not lift any channel above the page's rendered 3,2,4.
- **Pending-word hiding** is Tailwind group variants, not CSS rules (Group 2 deviation, approved).
- **Acceptance** is in `g3/acceptance-results.md`.

