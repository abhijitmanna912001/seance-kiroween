# Requirements Document

## Introduction

Feedback on the current build: the board feels random and chatty instead of creepy, and the UI looks lighter than a haunted game should. This feature changes three things in the existing app. It builds on `lib/board`, `lib/spirits`, `lib/stream`, `lib/session`, `components/seance`, `components/sound` and `app/globals.css`, and rebuilds none of them.

**Group 1, answers that fit the question.** Two real failures: "How will you kill me?" returns "THE WATER", because only five keyword categories exist and unmatched questions fall into a weak generic list. "what's ur name?" returns "A FISHERMAN", because the word "name" is in the `person` pattern and slang such as `ur` is not understood. Yes/no questions are a pure hash coin flip, so "Is anyone there?" can answer NO. This group adds slang normalization, eight new categories checked before the existing five, fixed answers for presence, escape and harm yes/no questions, the spirit's own name for name questions, and darker answer lists in each spirit's voice.

**Group 2, one word, no explanation.** A real board answers with one word. The poetic reply paragraph is removed from the experience. The Spirit Log shows the question, the spirit's name and the board word, and the word is the dominant element. The visible "The board spelled:" label goes away, and the word stays announced in the `aria-live` region. How far the removal goes (stop rendering only, or remove the paragraph end to end) is decided in `design.md` after a dependency report, with a stated preference for the lowest-risk route (Requirement 10).

**Group 3, darker UI.** Cards read grey, and a lighter vertical band shows behind the Spirit Log. This group finds and fixes the band, then darkens the theme tokens and lowers the fog, while keeping text at AA contrast and keeping every haunting-atmosphere invariant.

### Current behaviour this spec was written against

Read before writing, so the requirements name real code:

- `lib/board/answer.ts`: `normalizeQuestion` trims, lowercases, strips `\p{P}` and `\p{S}` (apostrophes vanish, so `can't` becomes `cant`) and collapses whitespace. `isNormalizedYesNo` checks the first word against an auxiliary list plus apostrophe-less contractions. `CATEGORY_PATTERNS` is ordered `warning`, `place`, `time`, `person`, else `generic`. `selectBoardAnswer` returns `GOODBYE` on the closing exchange, then `YES`/`NO` by hash parity for yes/no questions, else a list entry by `hash % list.length`, advanced by one if it equals the previous answer. `isValidBoardAnswer` accepts `YES`, `NO`, `GOODBYE` and `^[A-Z]+(?: [A-Z]+)?$` up to 12 characters. `BOARD_SPELLED_PREFIX` is `"The board spelled: "`.
- `lib/board/answer-lists.ts`: `ANSWER_LISTS` keyed by spirit id, five categories, five entries each. `AnswerCategory` is `"warning" | "place" | "time" | "person" | "generic"`.
- `lib/spirits/engine.ts`: `stableHash` (FNV-1a), `matchCategory` for the poetic reply (love, death, future, generic), `selectReply`, `computeVeilThickness`. This is the scripted paragraph selector. It is separate from the board answer selector.
- `app/api/ask/route.ts`: sends a `board` frame, then `chunk` frames (`segment: "reply"`, one code point each, paced by `pause`), then `done`. It records `{ question, reply, boardAnswer }`. On closing it sends a second `board` frame (GOODBYE) and `chunk` frames with `segment: "final"`.
- `components/seance/exchange-card.tsx` renders the question, the spirit name, the `BOARD_SPELLED_PREFIX` line and the `reply` paragraph. `spirit-log-list.tsx`, `spirit-log-shell.tsx` and `live-exchange-row.tsx` feed it.
- `components/seance/board.tsx` renders the live-region line with `BOARD_SPELLED_PREFIX`, `PoeticReveal` for the reply and the final text, and `ApparitionText` for a reloaded final text.
- `lib/sound/engine.ts` has no "speaking voice". The "dead air" duck (`syncDeadAir`) is keyed to `hesitation` voices, which come from the board sequence, not from the paragraph. The only sound that follows the paragraph is the optional word tick (`playWordTick`), fired by `PoeticReveal`'s `onWordRevealed` through `useSoundEngineEvents` (event `word`).
- `components/seance/seance-layout.tsx`: at `lg` the log section has `border`, `bg-card/40`, `backdrop-blur-sm` and `p-5`. `seance-atmosphere.tsx` has two fog blobs (`--veil` at `opacity-70`, `--glow` at `opacity-40`) in a `fixed -z-10` layer. `veil-atmosphere.tsx` adds three blurred radial blobs (`--glow` 25%, `--chart-3` 15%, `--primary` 20%). Candidates for the band, not yet confirmed (Requirement 12).
- `app/globals.css`: the `.dark` block holds the tokens that apply (the theme is forced to `dark`). `--background` is `oklch(0.14 0.02 300)`, `--card` is `oklch(0.212 0.019 322.12)`, `--border` is `oklch(1 0 0 / 10%)`.

## Glossary

- **Board_Answer**: As in `ouija-board-behavior`: `YES`, `NO`, `GOODBYE` or a Word_Answer.
- **Word_Answer**: One or two words, letters A to Z and single spaces only, at most 12 characters including the space.
- **Answer_Selector**: `selectBoardAnswer` in `lib/board/answer.ts`.
- **Slang_Normalizer**: The new step inside Normalized_Question that rewrites chat abbreviations to full words.
- **Normalized_Question**: The question after trim, lowercase, punctuation and symbol removal, whitespace collapse (existing), and then slang normalization (new).
- **Answer_Category**: The key into a spirit's answer lists. After this feature: `harm`, `presence`, `escape`, `own-name`, `why`, `how`, `stay`, `warning`, `place`, `time`, `person`, `generic`.
- **New_Category**: One of `harm`, `presence`, `escape`, `own-name`, `why`, `how`, `stay`.
- **Existing_Category**: One of `warning`, `place`, `time`, `person`, `generic`.
- **Category_Order**: The order in which categories are tested, first match wins: `harm`, `presence`, `escape`, `own-name`, `why`, `how`, `stay`, then `warning`, `place`, `time`, `person`, then `generic`.
- **Yes_No_Question**: A question for which `isNormalizedYesNo` is true.
- **Override_Answer**: A fixed `YES` or `NO` produced by Requirement 3 instead of the hash.
- **Spirit_Name_Answer**: The first name of the active spirit in uppercase: `MORWENNA`, `AMBROSE` or `LUCINDA`.
- **Board_Word**: The Board_Answer as shown in the Spirit Log.
- **Spirit_Log**: The list of recorded exchanges plus the live row, rendered by `SpiritLog`, `SpiritLogList`, `SpiritLogShell`, `LiveExchangeRow` and `ExchangeCard`.
- **Paragraph**: The spirit's explanatory text: the poetic reply (`segment: "reply"` chunk frames and `Exchange.reply`) and the closing final message (`segment: "final"`).
- **Live_Region**: The polite `aria-live` element in `components/seance/board.tsx` that announces the Board_Answer.
- **Stage_Band**: The lighter vertical band behind the Spirit Log, about 136 px to 1222 px wide at a 1440 px viewport.
- **Surface_Tokens**: `--background`, `--card`, `--popover`, `--muted`, `--secondary`, `--accent`, `--border`, `--input` in the `.dark` block of `app/globals.css`, plus the `--sidebar*` equivalents.
- **Fog_Layer**: The `.fog-layer` element and its two blobs in `SeanceAtmosphere`, plus the blobs in `VeilAtmosphere`.
- **Vignette_Alpha_Cap**: `VIGNETTE_ALPHA_CAP` (0.22) in `lib/atmosphere/mapping.ts`.
- **Test_Suite**: Vitest and fast-check, run by `npm test`.

## Requirements

### Group 1: Answers that fit the question

### Requirement 1: Slang normalization

**User Story:** As a visitor who types the way people type in chat, I want "ur", "u" and "wat" understood, so that the board answers what I meant.

#### Acceptance Criteria

1. THE Slang_Normalizer SHALL replace each whole-word token `u` with `you`, `ur` with `your`, `r` with `are`, `wat` with `what` and `y` with `why`, and SHALL NOT change a token that only contains one of these strings (for example `your`, `you`, `year`, `water`, `why`, `are`).
2. THE Slang_Normalizer SHALL run after the existing normalization (trim, lowercase, punctuation and symbol removal, whitespace collapse), so that apostrophe handling is unchanged: `what's` becomes `whats`, then stays `whats`.
3. THE Normalized_Question used for yes/no detection, category matching and the hash SHALL be the slang-normalized text, so that "r u there" is detected as the Yes_No_Question "are you there" and "do u believe in ghosts" is detected as "do you believe in ghosts".
4. THE Slang_Normalizer SHALL be idempotent: normalizing an already normalized question returns it unchanged.
5. THE Slang_Normalizer SHALL be pure, SHALL run in linear time and SHALL NOT throw for any input string, including the empty string, whitespace-only strings and non-ASCII text.
6. THE answer for a question that contains no slang token SHALL be identical to the answer before this feature wherever the question's category and yes/no status are unchanged by Requirements 2 and 3.

### Requirement 2: New categories, checked first

**User Story:** As a visitor, I want a question about death, ghosts, leaving, names, reasons, methods or staying to get an answer about that, so that the board does not feel random.

#### Acceptance Criteria

1. THE Answer_Selector SHALL test categories in the Category_Order and SHALL use the first category whose pattern matches the Normalized_Question. All seven New_Categories SHALL be tested before any Existing_Category.
2. THE `harm` pattern SHALL match the whole words or phrases kill, die, death, dead, murder, hurt, harm and `end me`.
3. THE `presence` pattern SHALL match the phrases `is anyone there`, `are there any ghosts`, `is there a ghost`, `is there a spirit`, `are you here`, `do you believe in ghosts` and the whole word `anyone`.
4. THE `escape` pattern SHALL match the whole words or phrases leave, escape, `let me go`, quit and stop.
5. THE `own-name` pattern SHALL match `your name`, `who are you`, and `name of the ghost` or `name of the spirit` (with an optional `the` before the noun, for example "what is the name of the ghost").
6. THE `why` pattern SHALL match a question whose first word is `why`. THE `how` pattern SHALL match a question whose first word is `how`. THE `stay` pattern SHALL match the whole words stay and staying.
7. Every pattern SHALL match whole words only (word boundaries), so that `skill`, `diet`, `deader`, `anyone's` handled by punctuation stripping, `quitting` and `leaves` follow the stated rule and never match by substring. THE design SHALL list the exact word forms (for example whether `leaving` and `died` count) and the tests SHALL pin them.
8. THE existing patterns for `warning`, `place`, `time` and `person` SHALL be kept, with one change: THE `name` word SHALL be removed from the `person` pattern, because name questions are now handled by `own-name`.
9. WHEN a question matches no pattern, THE category SHALL be `generic`.
10. THE category matcher SHALL be pure, deterministic and linear time, and SHALL NOT throw for any input.

### Requirement 3: Yes/no overrides

**User Story:** As a visitor, I want "Is anyone there?" to always be YES and "Can I leave?" to always be NO, so that the board feels like it knows the room.

#### Acceptance Criteria

1. WHEN the question is a Yes_No_Question and its category is `presence`, THE Answer_Selector SHALL return `YES`, regardless of spirit, exchange count and previous answer.
2. WHEN the question is a Yes_No_Question and its category is `escape`, THE Answer_Selector SHALL return `NO`.
3. WHEN the question is a Yes_No_Question and its category is `harm`, THE Answer_Selector SHALL return `YES` ("will you hurt me" is always YES).
4. WHEN the question is a Yes_No_Question in any other category, THE Answer_Selector SHALL keep the existing behaviour: `YES` when the hash is even, `NO` when it is odd.
5. A Yes_No_Question SHALL always get `YES` or `NO`. The category lists SHALL NOT be used for it, even when the category is `own-name`, `why`, `how` or `stay`. Assumption, see Open questions.
6. Because the categories are tested in the Category_Order, a question that matches `harm` and `escape` ("will you kill me if I leave") SHALL be treated as `harm`, and one that matches `presence` and `escape` SHALL be treated as `presence`.
7. A question that is not a Yes_No_Question SHALL NOT receive `YES` or `NO` from any override ("Is anyone there" is a yes/no question, "Who is there" is not and gets a Word_Answer).
8. THE Override_Answer SHALL be exempt from the no-repeat rule, as `YES` and `NO` already are.
9. THE `closing` rule SHALL stay first: WHEN `isClosingExchange` is true, THE Answer_Selector SHALL return `GOODBYE` before any override is considered.

### Requirement 4: Own-name answers

**User Story:** As a visitor, I want the spirit to say its own name when I ask who it is, so that it does not call itself a fisherman.

#### Acceptance Criteria

1. WHEN the question is not a Yes_No_Question and its category is `own-name`, THE Answer_Selector SHALL return the Spirit_Name_Answer: `MORWENNA` for `morwenna`, `AMBROSE` for `ambrose` and `LUCINDA` for `lucinda`.
2. THE `own-name` list of each spirit SHALL contain exactly its Spirit_Name_Answer.
3. THE Spirit_Name_Answer SHALL be exempt from the no-repeat rule, because the list has one entry. Asking the name twice in a row returns the name twice.
4. THE Spirit_Name_Answer SHALL be valid under `isValidBoardAnswer` and SHALL be derived from the catalog name, not typed twice: a test SHALL assert that it equals the first word of `Spirit.name` in uppercase for every spirit in the catalog.
5. WHEN the spirit id is unknown, THE Answer_Selector SHALL keep the existing fallback to the `morwenna` lists.

### Requirement 5: Darker answer lists in each spirit's voice

**User Story:** As a visitor, I want short, ominous answers that sound like the spirit I summoned, so that the board feels haunted and not chatty.

#### Acceptance Criteria

1. THE `ANSWER_LISTS` of every spirit SHALL be rewritten for every Answer_Category. Existing entries MAY be kept only if they meet this requirement.
2. EVERY New_Category and Existing_Category list, except `own-name`, SHALL hold at least 8 distinct entries, and the `generic` list SHALL hold at least 10 distinct entries.
3. EVERY entry SHALL be a valid Word_Answer: uppercase A to Z and single spaces, one or two words, no leading or trailing space, at most 12 characters.
4. NO entry SHALL equal `YES`, `NO` or `GOODBYE`, and NO list SHALL contain the same entry twice.
5. THE entries SHALL be short and ominous and SHALL contain no filler words (for example `INDEED`, `PERHAPS`, `HONEY`, `HEE HEE`, `QUITE SO`). Examples of the target tone: `BEHIND YOU`, `DROWNING`, `TONIGHT`, `NEVER`.
6. THE voices SHALL differ: Morwenna is a drowned witch (sea, tide, salt, drowning), Ambrose is a Victorian undertaker (grave, coffin, mourning, the dead's paperwork), Lucinda is a 1920s jazz singer (last call, smoke, the final song). EVERY spirit SHALL have at least 3 entries in each list that appear in no other spirit's lists.
7. THE entries of `harm` SHALL answer "how/when/who will you hurt me" in the same voice as the others: threats and methods, not reassurance.
8. THE entries of `why` SHALL be reasons (one or two words), `how` SHALL be methods, `stay` SHALL be commands or refusals, `escape` SHALL be refusals or traps, and `presence` SHALL be place-and-proximity words. These lists are used when the question is not a Yes_No_Question (for example "Why me?", "How will you kill me?", "Who is there?").
9. THE lists SHALL stay in `lib/board/answer-lists.ts`. THE `AnswerCategory` type SHALL list all twelve categories, and the type SHALL make a missing list a compile error.

### Requirement 6: Existing invariants stay

**User Story:** As a developer, I want every guarantee the board already makes to keep holding, so that the new answers cannot break the board, the log or the stream.

#### Acceptance Criteria

1. EVERY Board_Answer SHALL satisfy `isValidBoardAnswer`: uppercase A to Z, one or two words, at most 12 characters, with `YES`, `NO` and `GOODBYE` as the only exceptions to the word rule.
2. THE Answer_Selector SHALL stay deterministic: identical spirit id, question, exchange count, status, previous answer and closing flag give identical output.
3. THE Answer_Selector SHALL NOT return an answer equal to the previous Board_Answer when it is a Word_Answer from a list with at least 2 entries, as in `ouija-board-behavior` Requirement 4. The exemptions are `YES`, `NO`, `GOODBYE` and the single-entry `own-name` list.
4. `GOODBYE` SHALL be returned only when `isClosingExchange` is true.
5. THE question text SHALL still not influence the answer beyond its Normalized_Question (questions that differ only in case, whitespace, punctuation or slang spelling that normalizes to the same text SHALL get the same answer).
6. THE answer path SHALL make no network call and read no environment variable.
7. THE `Planchette` timing for a 12-character answer SHALL stay within `Board_Answer_Max_Duration` (8000 ms), which already holds for every valid Word_Answer.

### Group 2: One word, no explanation

### Requirement 7: The Spirit Log shows the question, the spirit and the word

**User Story:** As a visitor, I want each log entry to show what I asked, who answered and the one word the board spelled, so that the log reads like a séance record.

#### Acceptance Criteria

1. EVERY Spirit_Log entry (recorded exchange and live row) SHALL show exactly three things: the question, the spirit's name and the Board_Word.
2. THE Spirit_Log SHALL NOT render the Paragraph (`Exchange.reply`, the live `reply` text or the final message) in any entry.
3. THE Spirit_Log SHALL NOT render the visible text "The board spelled:" in any entry.
4. THE Board_Word SHALL be the visually dominant element of the entry: larger than the question and the spirit name, set in the heading font (Playfair Display), uppercase, with wide letter spacing (CSS `letter-spacing`, not one element per letter) and a glow drawn from the theme tokens.
5. WHEN a stored exchange has no `boardAnswer` (legacy), THE entry SHALL show the question and the spirit's name and no Board_Word, without error and without falling back to the Paragraph.
6. WHEN the live row has a Board_Word that is still being spelled, THE live row SHALL show the Board_Word only after the Board_Answer is finished (as the existing live region does), so that the log does not spoil the answer while the planchette is still moving. Until then it SHALL show the question and the spirit's name.
7. THE entry order (newest first), the 50-exchange cap, the empty-log message and the `aria-busy` state of the live row SHALL stay unchanged.
8. THE Board_Word SHALL use theme tokens only and SHALL meet 4.5:1 contrast against the card surface after Requirement 13.

### Requirement 8: Board word is kept for assistive technology

**User Story:** As a screen reader user, I want the board word announced, so that I do not depend on seeing the planchette or the log.

#### Acceptance Criteria

1. THE Live_Region SHALL keep announcing the Board_Answer with the text `The board spelled: <ANSWER>` when the Board_Answer is finished, with the same timing as today (`ouija-board-behavior` Requirement 14.1), for the reply answer and for GOODBYE.
2. THE visible UI SHALL NOT show that text. THE Live_Region SHALL stay visually hidden (for example `sr-only`) and SHALL NOT be `display: none` or `aria-hidden`.
3. EACH Spirit_Log entry SHALL give the Board_Word an accessible name that states what it is. A visually hidden prefix such as "The board spelled" MAY be used. This SHALL NOT be visible text and SHALL NOT be inside the Live_Region.
4. THE letter-spacing of the Board_Word SHALL NOT split the word into separate reading units: a screen reader SHALL read `MORWENNA` as a word, not as letters.
5. THE Test_Suite SHALL assert that the Live_Region text still contains the answer, and that no element visible to a sighted user contains the text "The board spelled".

### Requirement 9: The Paragraph leaves the experience

**User Story:** As a visitor, I want one word and no explanation, so that the spirit stays cryptic.

#### Acceptance Criteria

1. NO screen SHALL render the poetic reply or the closing final message. This covers the live row, recorded entries, the board area (`PoeticReveal`, `ApparitionText`) and the reloaded closed-session view.
2. THE closing exchange SHALL keep its GOODBYE board sequence and the drift-off, and the session SHALL still close and offer "Begin a new séance". THE `finalMessage` text SHALL NOT be shown. Instead, once the GOODBYE sequence has finished (or at once on a reload of an ended session), THE Seance_Screen SHALL show one short plain status line, `The séance has ended.`, next to the "Choose another spirit" link, not in the spirit's voice, and THE Live_Region SHALL announce the same text. (Approved in review. The status line is a fixed string, so a long `finalMessage` needs no shortening.)
3. THE `Exchange` type, the session store and the 50-exchange cap SHALL keep their shape unless `design.md` chooses removal end to end (Requirement 10).
4. THE Skip action SHALL still finish the board sequence at once and SHALL keep working with no Paragraph to reveal.
5. THE Ask control, the veil decrement, the 280-character limit, the error messages and the status codes of `POST /api/ask` SHALL stay unchanged.
6. WHEN a Paragraph is removed from the UI, THE gate "do not show the reply before the board answer finishes" (`ouija-board-behavior` Requirement 10) SHALL no longer apply, and the reveal timers SHALL not be scheduled, so that no timer runs for text that is never shown.

### Requirement 10: Dependency report and the chosen route

**User Story:** As the maintainer, I want to see what depends on the Paragraph before anything is removed, and I want the lowest-risk route, so that the change cannot break the sound or the stream.

#### Acceptance Criteria

1. BEFORE any code change for Group 2, THE implementer SHALL report the dependencies of the chunk frames, `lib/spirits/engine.ts` (`selectReply`, `ReplyTemplate`) and the sound engine (speaking voice, dead-air duck) on the Paragraph, and SHALL write that report into `design.md`.
2. THE report SHALL cover at least: `lib/stream/frames.ts` and the `chunk` and `done` frames; `lib/stream/chunker.ts` and `lib/stream/pacing.ts`; `lib/stream/live-exchange.ts` (`reply-chunk`, `final-chunk`, the `reconciling` phase); `seance-client.tsx` (stream decode, `done` handling, the deferred closing flow); `board.tsx` and `PoeticReveal` (`onRevealFinished`, `onWordRevealed`, the reveal gate); `lib/board/reveal-schedule.ts` and `reveal.ts`; `lib/provider` and `ScriptedSpiritProvider` (`reply`, `closing`); `lib/session` (`reply`, `finalMessage`); `lib/sound` and `components/sound/use-sound-engine-events.ts`; and every test that reads reply or chunk text.
3. THE report SHALL state, from the current code, that: the sound engine has no speaking voice; the dead-air duck depends on `hesitation` voices only (board sequence), not on chunks; the only sound tied to the Paragraph is the optional word tick (`word` event from `PoeticReveal.onWordRevealed`, `playWordTick`); and which tests depend on chunk frames.
4. IF the sound engine or any test depends on chunk frames, THEN THE implementer SHALL keep the stream protocol and the `chunk` and `done` frames unchanged and SHALL only stop rendering the Paragraph. OTHERWISE it MAY remove the Paragraph end to end.
5. THE decision, the evidence for it and the consequences (for example that word ticks stop playing, or that `done` is still the end-of-reply signal) SHALL be written in `design.md`.
6. WHICHEVER route is chosen, THE `done` frame SHALL still tell the client the exchange is recorded, the veil value and whether the session is closing, and a stream that ends without `done` SHALL still show the existing error state.
7. IF the stream protocol is kept, THE route MAY keep sending `chunk` frames, and THE Test_Suite SHALL still pass for them. IF the paragraph is removed end to end, THE frame codec, the route, the client, the reducer and every test SHALL change together in one task, with no half-removed state.
8. THE `SpiritProvider` interface and `ScriptedSpiritProvider` SHALL stay (the interface is a documented extension point), whichever route is chosen.

### Requirement 11: Docs and specs that assumed the paragraph

**User Story:** As a reader of the repo, I want the documents to describe what the app does, so that nothing claims a paragraph that is not shown.

#### Acceptance Criteria

1. THE `README.md` SHALL be updated wherever it describes the poetic reply, the word-by-word reveal or the "board spelled" log label. At least the intro sentence, the flow bullets and the Streaming bullet need review.
2. THE `.kiro/steering` product, tech and structure documents SHALL be updated wherever they describe the poetic reply (`product.md` flow step 3 and stream protocol, the `PoeticReveal` component in the structure document).
3. THE `ouija-board-behavior` requirements SHALL be amended where they assume the paragraph: the Introduction and Glossary (`Poetic_Reply`, `Apparition_Text`, `Poetic_Reveal`, `Reveal_Word`, `Reveal_Interval`, `Reveal_Duration`), Requirement 3 (the Answer_Lists size and categories), Requirement 6 (the chunk frames, depending on the route of Requirement 10), Requirement 8.8 to 8.10 (reveal timing), Requirement 10 (poetic reply after the board answer), Requirement 11.3 to 11.5 (the "The board spelled" label), Requirement 14.2 (label contrast), Requirement 16 (Skip of the reveal), and the matching parts of its `design.md` and `tasks.md`. Superseded criteria SHALL be marked superseded by `spirit-voices` with a reason, not silently deleted.
4. THE `seance-sound-design` requirements SHALL be amended where they assume the reveal (the optional word tick, Requirement 5.6, and the sentence about `PoeticReveal`), per the route of Requirement 10.
5. THE `haunting-atmosphere` requirements SHALL be amended only where Group 3 changes them (Requirement 8 and the token values mentioned in Requirement 2.6 and 3.6), with the reason stated.
6. THE tests that assert the label, the paragraph or the reveal (`exchange-card.label.property.test.ts`, `board.liveregion.property.test.ts`, `board.skip.property.test.ts`, `poetic-reveal.pacing.property.test.ts`, `seance-client.cancellation.property.test.ts`, `board-sound.test.tsx`, `use-sound-engine-events.test.tsx` and the route tests) SHALL be updated or retired with a stated reason in `tasks.md`, and no test SHALL be loosened silently.

### Group 3: Darker UI

### Requirement 12: Find and fix the Stage_Band

**User Story:** As a visitor, I want a flat dark page behind the log, so that no lighter slab makes the screen look washed out.

#### Acceptance Criteria

1. THE implementer SHALL reproduce the Stage_Band at a 1440 px wide viewport in a real browser (the Playwright tool is available) and SHALL measure which element draws it, using computed styles and bounding boxes, before changing any CSS. The reproduction and the measured cause SHALL be written into `design.md`.
2. THE investigation SHALL check at least these candidates: the `lg` log section (`bg-card/40`, `backdrop-blur-sm`, `border`); the `VeilAtmosphere` blobs; the `SeanceAtmosphere` fog blobs (`--veil` and `--glow` radial gradients) and their `animate-fog` movement; the fixed vignette wrapper and `.vignette-layer`; and `main`'s `max-w` and padding. The bounds 136 px to 1222 px SHALL be compared with the measured boxes.
3. THE fix SHALL remove the cause at its source (an element, a gradient, an opacity or a `backdrop-filter`), and SHALL NOT hide it by painting a dark box over it.
4. AFTER the fix, THE luminance sampled along a horizontal line in a gap between cards (a row with no card, text or board) SHALL vary by no more than 0.02 in OKLCH lightness between the left page margin and the centre of the former band, at 1440 px wide and at 1280 px wide, at veil 100 and at veil 10. The measurement method and results SHALL be recorded in `design.md`.
5. THE log panel at `lg` SHALL still be distinguishable as a panel through its border, and SHALL still scroll on its own and stay sticky, unless `design.md` records that the panel itself is the cause and justifies the change.
6. THE fix SHALL NOT add a second `.vignette-layer`, a second flicker or a new layer above the controls.

### Requirement 13: Darken the theme

**User Story:** As a visitor, I want the game to look like a dark room with a few lit things in it, so that it feels haunted and not like a grey app.

#### Acceptance Criteria

1. THE `.dark` `--background` SHALL be near-black: OKLCH lightness at most 0.10 and chroma at most 0.02.
2. THE `.dark` `--card`, `--popover` and `--sidebar` SHALL be much darker than today (`oklch(0.212 0.019 322.12)`): lightness at most 0.15, and at least 0.02 above `--background`, so cards stay visible against the page.
3. THE `.dark` `--muted`, `--secondary` and `--accent` SHALL be darker in the same proportion and SHALL stay distinguishable from `--card`.
4. THE `.dark` `--border` and `--sidebar-border` SHALL be subtler than today's `oklch(1 0 0 / 10%)`: at most 7% white alpha, or an equivalent dark warm tint. THE `--input` SHALL be adjusted so the question input stays visible against its card.
5. THE Fog_Layer SHALL be dimmer: THE fog blob opacities in `SeanceAtmosphere` (today 70% and 40%) and in `VeilAtmosphere` (today 25%, 15% and 20%) SHALL each be reduced to at most half of today's value, or by an equal change to the tokens they draw from (`--veil`, `--glow`).
6. THE lowering of the fog SHALL NOT change `veilAtmosphere` in `lib/board/atmosphere.ts` or its tests (`haunting-atmosphere` Requirement 6.4 keeps that function unchanged). The reduction SHALL be done in CSS or in the components. The veil-to-fog relation (thinner veil, denser fog) SHALL still hold.
7. THE `--primary` token SHALL stay violet, darker and desaturated, with `primary-foreground` on `primary`, the focus ring and the Ask button staying at AA. A new deep ember or blood-red token (`--ember`) SHALL carry the red accents only: the Board glow tint, the Vignette shade, the Veil meter and the latest Board_Word border. THE red SHALL intensify as the veil thins (glow tint, vignette opacity and meter colour all follow the veil), SHALL be low in area, and SHALL NOT be used as `--primary`. `--destructive` stays as the text-safe red for error text. No new hard-coded color SHALL be added outside token definitions in `app/globals.css`. (Approved in review.)
8. THE `:root` (light) token block MAY stay unchanged, because the theme is forced to `dark` and there is no toggle.
9. NO file other than `app/globals.css` and, where a class carries the value, the components named in Requirements 12 and 13.5 SHALL need to change for the token update. `components/ui` SHALL NOT be forked.

### Requirement 14: Contrast stays AA

**User Story:** As a visitor with low vision, I want text to stay readable on the darker theme, so that darker never means unreadable.

#### Acceptance Criteria

1. EVERY foreground and background pair already checked by `lib/contrast.test.ts` and `lib/atmosphere/contrast.test.ts` SHALL stay at a contrast ratio of at least 4.5:1 with the new tokens, with the Vignette at its alpha cap, and with the Board glow at its peak.
2. THE contrast tests SHALL keep reading the shipped `app/globals.css` through `lib/atmosphere/css-test-helpers.ts`. They SHALL NOT be changed to read a copy.
3. THE expectations of these tests MAY change only where the new colors justify it (for example a different token value or a new pair). Each changed expectation SHALL be listed in `tasks.md` with the reason. The AA threshold of 4.5:1 SHALL NOT be lowered.
4. THE Test_Suite SHALL add contrast checks for the new Board_Word (large text on the card surface, at least 4.5:1) and for `--muted-foreground` on the new `--card`, `--muted` and `--background`.
5. THE focus ring, the veil meter's low state and the sound toggle SHALL stay visible against the darker surfaces (at least 3:1 for non-text UI components).

### Requirement 15: Atmosphere invariants stay

**User Story:** As a developer, I want the haunting rules to survive the darker theme, so that the polish work already done is not lost.

#### Acceptance Criteria

1. THE Seance_Screen SHALL contain exactly one element with class `vignette-layer` and exactly one element with `data-haunt-vignette`, and they SHALL be the same element.
2. THE Seance_Screen SHALL contain exactly one flicker, `@keyframes haunt-flicker` on `.board-candle`, animating `opacity` only, with no more than 3 ramps in any one-second window.
3. `VIGNETTE_ALPHA_CAP` SHALL stay at 0.22 or below, and the vignette alpha at every pixel SHALL stay at or below the cap.
4. THE `@media (prefers-reduced-motion: reduce)` block SHALL keep switching off every animation and transition it switches off today, and any animation or transition added by this feature SHALL be switched off there too.
5. THE question input, the Ask button and the Skip button SHALL stay at `z-30`, above the vignette (`z-20`). The Vignette SHALL keep `aria-hidden="true"` and `pointer-events: none`.
6. THE existing tests `single-vignette.test.ts`, `seance-atmosphere.test.tsx`, `haunting-wiring.test.tsx` and `lib/atmosphere/*.test.ts` SHALL pass, with expectation changes only as Requirement 14.3 allows.
7. THE `app/globals.css` file SHALL NOT be formatted with Prettier. Edits SHALL be made by targeted replacement of the changed declarations, and a `git diff` of the file SHALL show only the intended lines.

### Cross-cutting

### Requirement 16: Property tests (fast-check)

**User Story:** As a developer, I want the answer guarantees stated as properties, so that a bad list entry or a bad pattern fails the build.

#### Acceptance Criteria

1. THE Test_Suite SHALL include fast-check property tests in `lib/board/answer.property.test.ts` (or a similarly named file next to the code), with the project default of 100 runs, and SHALL state expected values as literals, not as imports of the constants under test.
2. **Every list entry is valid.** FOR every spirit id and every Answer_Category, every entry SHALL satisfy `isValidBoardAnswer`, SHALL equal its own uppercase form, SHALL not equal `YES`, `NO` or `GOODBYE`, and SHALL be unique within its list.
3. **No entry over 12 characters.** FOR every entry in every list, `entry.length <= 12`. THE test SHALL also check that every list holds at least 8 entries (10 for `generic`), and that `own-name` holds exactly one.
4. **Presence always YES.** FOR any spirit, exchange count, previous answer, and any presence phrase (each pattern of Requirement 2.3 that forms a yes/no question, with random case, surrounding whitespace, trailing punctuation and slang variants such as `u`), the answer SHALL be `YES` when the session is not closing.
5. **Escape always NO.** FOR any spirit, exchange count, previous answer, and any yes/no question that contains an escape phrase and no harm or presence phrase, the answer SHALL be `NO` when the session is not closing.
6. **Harm yes/no always YES.** FOR any yes/no question that contains a harm phrase, the answer SHALL be `YES` when the session is not closing.
7. **Own-name equals the spirit name.** FOR each spirit and any non-yes/no own-name phrase, the answer SHALL equal `MORWENNA`, `AMBROSE` or `LUCINDA` as written literally in the test.
8. **Slang normalization keeps answers valid.** FOR any generated string, with and without slang tokens (`u`, `ur`, `r`, `wat`, `y`) substituted, `selectBoardAnswer` SHALL return a value for which `isValidBoardAnswer` is true, SHALL NOT throw, and normalization SHALL be idempotent. A question made only of slang tokens and a question with a slang token inside a longer word (`your`, `water`, `year`) SHALL be covered.
9. **Invariants.** FOR any input, the answer SHALL be deterministic; `GOODBYE` SHALL be returned if and only if `isClosingExchange` is true; and a Word_Answer SHALL differ from `previousBoardAnswer` except for the exempt cases of Requirement 6.3.
10. **Category order.** FOR a question built from a New_Category phrase and an Existing_Category phrase, the New_Category SHALL win. FOR a question containing `name` and no `own-name` phrase, the category SHALL NOT be `person` through the word `name`.

### Requirement 17: Example tests

**User Story:** As a developer, I want the reported failures pinned as examples, so that they cannot return.

#### Acceptance Criteria

1. THE Test_Suite SHALL include one example test per row below, run for each of the three spirits. Expected values are exact where stated and category-based otherwise. All rows assume an open session and a non-closing exchange.

| Question | Expected |
| --- | --- |
| "How will you kill me?" | not yes/no (first word `how`). Category `harm` (harm wins over `how`). Answer is an entry of the spirit's `harm` list, and is not `THE WATER` |
| "are there any ghosts?" | `YES` |
| "do u believe in ghosts?" | `YES` (slang `u` becomes `you`, then `presence`) |
| "what's ur name?" | the Spirit_Name_Answer (`whats ur name` becomes `whats your name`, category `own-name`), and not `A FISHERMAN` |
| "What is the name of the ghost?" | the Spirit_Name_Answer |
| "Will you make me leave the game?" | `NO` (yes/no, category `escape`) |
| "Can I leave?" | `NO` |
| "Why me?" | not yes/no, category `why`, an entry of the spirit's `why` list |

2. THE Test_Suite SHALL also include: "is anyone there" is `YES`; "will you hurt me" is `YES`; "who are you" is the Spirit_Name_Answer; "r u there" is `YES`; "wat do u want" gets a Word_Answer and not `YES` or `NO`; a question that contains `skill` or `diet` does not match `harm` by substring; and the closing exchange still returns `GOODBYE`.
3. THE Test_Suite SHALL include example tests for Group 2: the Spirit_Log entry shows the question, the spirit name and the Board_Word and no Paragraph text; the visible markup contains no "The board spelled"; the Live_Region still contains it; the Board_Word has the larger size class than the question; a legacy exchange without `boardAnswer` renders without error.
4. THE Test_Suite SHALL include example tests for Group 3 that read the shipped `app/globals.css`: the `.dark` background, card, popover and border values meet Requirement 13; the fog opacities meet Requirement 13.5; there is exactly one `.vignette-layer` rule block and one `haunt-flicker` keyframes block; and the reduced-motion block still lists the animations of Requirement 15.4.
5. AFTER writing tests for CSS or wiring, THE implementer SHALL perform the manual mutation checks described in `tech.md` (remove a class, flip a value, drop a property), confirm the suite fails, restore the file and confirm with `git diff`. Survivors SHALL be explained.

### Requirement 18: Done means verified

**User Story:** As the maintainer, I want proof that the change works, so that I can merge it.

#### Acceptance Criteria

1. `npm run typecheck`, `npm run lint`, `npm run build` and `npm test` SHALL all pass.
2. THE implementer SHALL load `/seance` in a real browser and confirm, with screenshots at 1440 px and at a narrow width, that the Stage_Band is gone, the theme is dark, the log shows only the question, the spirit and the board word, and the "The board spelled" text is not visible.
3. THE implementer SHALL ask the eight example questions of Requirement 17 in the running app and confirm the board answers.
4. THE implementer SHALL NOT start `npm run dev` from an agent session. The maintainer runs it, per `tech.md`.
5. THE feature SHALL add no dependency, no route, no environment variable and no audio file, and the app SHALL run with zero environment variables.
6. `.kiro/specs/spirit-voices/design.md` and `tasks.md` SHALL be written only after this document is approved.

## Open questions for review

All seven items were answered in review. Resolutions: (1) the final message is hidden and replaced by the fixed status line (Requirement 9.2); (2) a coin flip is fine for yes/no in `own-name` and `stay`, with no extra rules; (4) `--primary` stays violet and darker, red is an accent only (Requirement 13.7); (3), (5) and (6) approved as written. Item 7 is recorded in `design.md`. The original wording is kept below for the record.

1. **Closing final message.** The request says to remove the spirit's explanatory paragraph. This document also hides the closing `finalMessage`, so the last exchange shows GOODBYE and nothing else. Should the final message stay visible as the one exception?
2. **Yes/no with a New_Category.** "Is your name Morwenna?" and "Do you want me to stay?" are yes/no questions in `own-name` and `stay`. Rule 3 only overrides presence, escape and harm, so these get a hash YES or NO (Requirement 3.5), never a list word. Is a coin flip acceptable there, or should `stay` yes/no be fixed too?
3. **Own-name repeats.** Asking the name twice returns the same name twice, because the one-entry list cannot honour the no-repeat rule (Requirement 4.3).
4. **Accent colour.** The current accent is violet (`--primary`, `--glow`). Requirement 13.7 reads "keep a faint warm or blood-red accent" as red/warm on borders, glow tint and the low-veil meter, with violet left as is. Should `--primary` and `--glow` also move toward red?
5. **Fog and `veilAtmosphere`.** To keep `lib/board/atmosphere.ts` and its tests untouched (as `haunting-atmosphere` requires), the lower fog is a CSS or component change, not a change to the fog function (Requirement 13.6).
6. **Word forms.** Requirement 2.7 leaves open whether `leaving`, `died`, `dying` and `killed` match. The design will propose a list and the tests will pin it.
7. **Word tick.** If the stream protocol is kept and the Paragraph is simply not rendered (the expected route, since `PoeticReveal` drives the optional word tick and several tests read chunk frames), word ticks stop playing. Requirement 10 records that as a consequence in `design.md`.
