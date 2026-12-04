# Implementation Plan: Spirit Voices

## Overview

Three groups, in this order: answers (Group 1), one word and no paragraph (Group 2), darker theme (Group 3). Each group ends with a checkpoint. Group 1 is pure `lib/board` code and tests. Group 2 changes components and the stream context. Group 3 changes `app/globals.css` and a few class names. No new dependency, route, environment variable or audio file.

Rules that apply to every task:

1. **Stack rules** from the workspace steering files: no `useMemo`, `useCallback` or `React.memo`, no refs read in render, no state set in render, theme tokens only (no hex or color functions outside token definitions), Server Components by default, `@/` imports, `cn()` for conditional classes. Before writing Next.js-specific code, read the relevant guide in `node_modules/next/dist/docs/` (see `AGENTS.md`). Do not remove the `nextjs-agent-rules` block in `AGENTS.md`.
2. **Do not run Prettier on `app/globals.css`.** Edit it by targeted replacement of single declarations, and check `git diff app/globals.css` after every edit that touches it. Prettier is run only on the `.ts` and `.tsx` files a task changes: `npx prettier --write <those files>`.
3. **Do not start `npm run dev` from an agent session.** The maintainer runs it. Browser checks use the server already running on `localhost:3000` (ask the maintainer to start it if it is not).
4. **Property tests** use fast-check with the global `numRuns` of 100 and state expected values as literals, not as imports of the constants they check.
5. **Test changes are explicit.** Every changed or retired test is listed in its task with the reason. No assertion is loosened silently and the AA threshold of 4.5:1 is never lowered.
6. **Untouched code** (guard with `git diff --stat` at each checkpoint): `app/api/**`, `lib/stream/**`, `lib/session/**`, `lib/provider/**`, `lib/spirits/**`, `lib/sound/**`, `lib/board/atmosphere.ts`.

Baseline: before task 1.1, run `npx vitest --run` and record the number of test files and tests that pass. Every checkpoint compares against it.

## Tasks

### Group 1: Answers that fit the question

- [x] 1. Baseline and category types
  - [x] 1.1 Record the baseline
    - Run `npm run typecheck`, `npm run lint` and `npx vitest --run`. Write the pass counts into a note at the top of this file's "Notes" section
    - Confirm the dev server on `localhost:3000` answers, for the later browser checks
    - _Requirements: 18.1_
  - [x] 1.2 Extend `AnswerCategory` and the list type in `lib/board/answer-lists.ts`
    - `AnswerCategory` becomes the 12-member union: `harm`, `presence`, `escape`, `own-name`, `why`, `how`, `stay`, `warning`, `place`, `time`, `person`, `generic`
    - `SpiritAnswerLists` stays `Readonly<Record<AnswerCategory, readonly string[]>>`, so a missing list is a compile error
    - _Requirements: 5.9_

- [x] 2. Rewrite the answer lists
  - [x] 2.1 Write the lists for Morwenna, Ambrose and Lucinda
    - Use the tables in `design.md` section 3.4 exactly: 8 entries per category, 10 for `generic`
    - Build each `own-name` list from the catalog: import `SPIRITS` from `@/lib/spirits/catalog` and use the first word of `name`, uppercased. Do not type the names twice
    - Drop the filler entries listed in the design
    - Keep `ANSWER_LISTS` keyed by spirit id and typed `Readonly<Record<string, SpiritAnswerLists>>`
    - _Requirements: 4.1, 4.2, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [x] 2.2 Update `lib/board/answer-lists.test.ts`
    - Change: five categories become twelve, "4+ distinct" becomes 8+ (10+ for `generic`), `own-name` has exactly one entry. Keep the A-Z, one or two words, 12 character and reserved-word checks
    - Add: at least 3 entries per list that appear in no other spirit's lists, no duplicate inside a list, and `own-name` equals `MORWENNA`, `AMBROSE`, `LUCINDA` as literals
    - Reason: the lists and the category count changed
    - _Requirements: 4.4, 5.2, 5.3, 5.4, 5.6_

- [x] 3. Normalization, categories and selection in `lib/board/answer.ts`
  - [x] 3.1 Add `normalizeSlang` and call it from `normalizeQuestion`
    - Token map: `u` to `you`, `ur` to `your`, `r` to `are`, `wat` to `what`, `y` to `why`. Whole tokens only, applied after the existing steps, so apostrophe stripping is unchanged
    - Pure, linear time, idempotent, never throws
    - Export `normalizeSlang` for tests
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - [x] 3.2 Replace the category patterns with the ordered list of `design.md` section 3.2
    - Order: `harm`, `presence`, `escape`, `own-name`, `why`, `how`, `stay`, `warning`, `place`, `time`, `person`, then `generic`
    - Word forms as listed in the design. Whole words only (`\b`). `why` and `how` anchor on the first word
    - Remove `name` from the `person` pattern
    - Export `CATEGORY_ORDER` is not needed. Keep `matchAnswerCategory` exported
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10_
  - [x] 3.3 Rework `selectBoardAnswer`
    - Keep `GOODBYE` first and the hash input format unchanged
    - Yes/no: `OVERRIDE[category] ?? (hash % 2 === 0 ? "YES" : "NO")` with `presence: YES`, `harm: YES`, `escape: NO`
    - Lists: `index = hash % list.length`, advance by one on a repeat only when `list.length > 1`
    - Keep the `Object.hasOwn` lookup and the Morwenna fallback
    - Format the file with `npx prettier --write lib/board/answer.ts lib/board/answer-lists.ts`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.3, 4.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

- [x] 4. Update the existing answer tests
  - [x] 4.1 `answer.yesno.property.test.ts`
    - Change: the hash-parity property applies only to yes/no questions whose category is not `presence`, `escape` or `harm`. Generators for that property avoid those phrases
    - Reason: those three categories now override the hash
    - _Requirements: 3.4_
  - [x] 4.2 `answer.norepeat.property.test.ts`
    - Change: exempt `own-name`. Everything else keeps the no-repeat guarantee
    - Reason: the single-entry list cannot honour the rule (approved)
    - _Requirements: 4.3, 6.3_
  - [x] 4.3 `answer.shape`, `validation`, `determinism`, `goodbye` property tests
    - Run unchanged. If one fails, fix the cause in the code, not the test. Add slang-bearing inputs (`u`, `ur`, `r`, `wat`, `y`) to their generators
    - _Requirements: 1.6, 6.1, 6.2, 6.4, 6.5_

- [x] 5. New property tests
  - [x] 5.1 Create `lib/board/answer.property.test.ts`
    - **Every list entry is valid:** for every spirit and category, `isValidBoardAnswer`, uppercase, not `YES`, `NO` or `GOODBYE`, unique in its list
    - **No entry over 12 characters**, and the minimum sizes (8, 10 for `generic`, 1 for `own-name`)
    - **Presence always YES:** each presence phrase that forms a yes/no question, with random case, whitespace, trailing punctuation and `u` for `you`, for any spirit, exchange count and previous answer, when not closing
    - **Escape always NO:** yes/no questions containing an escape phrase and no harm or presence phrase
    - **Harm yes/no always YES:** yes/no questions containing a harm phrase
    - **Own-name equals the spirit name:** for each spirit, any non-yes/no own-name phrase gives `MORWENNA`, `AMBROSE` or `LUCINDA`, written as literals
    - **Slang keeps answers valid:** for arbitrary strings, with and without slang tokens substituted, the answer satisfies `isValidBoardAnswer` and never throws, and `normalizeSlang` is idempotent. Cover a string of only slang tokens and tokens inside longer words (`your`, `water`, `year`)
    - **Invariants:** deterministic; `GOODBYE` if and only if `isClosingExchange`; a Word_Answer never equals `previousBoardAnswer` except for the `own-name` exemption
    - **Category order:** a question built from a new-category phrase and an existing-category phrase takes the new category; a question with `name` and no own-name phrase is not `person` through `name`
    - **Validates:** _Requirements: 1.1 to 1.6, 2.1 to 2.10, 3.1 to 3.9, 4.1 to 4.5, 5.2 to 5.4, 6.1 to 6.5, 16.1 to 16.10_
  - [x] 5.2 Create `lib/board/answer.examples.test.ts`
    - For each of the three spirits, one test per row of Requirement 17.1: "How will you kill me?" (an entry of the spirit's `harm` list, not `THE WATER`), "are there any ghosts?" (`YES`), "do u believe in ghosts?" (`YES`), "what's ur name?" (the spirit name, not `A FISHERMAN`), "What is the name of the ghost?" (the spirit name), "Will you make me leave the game?" (`NO`), "Can I leave?" (`NO`), "Why me?" (an entry of the `why` list)
    - Extra cases of Requirement 17.2: "is anyone there" is `YES`, "will you hurt me" is `YES`, "who are you" is the spirit name, "r u there" is `YES`, "wat do u want" is a Word_Answer, `skill` and `diet` do not match `harm`, the closing exchange is `GOODBYE`
    - Pin the word forms of Requirement 2.7 (`killed`, `died`, `dying` match harm; `leaves`, `left`, `stays` do not)
    - Write expected values as literals
    - _Requirements: 17.1, 17.2, 2.7_

- [x] 6. Checkpoint 1: answers
  - Run `npm run typecheck`, `npm run lint`, `npx vitest --run lib/board`, then the full `npx vitest --run`. All pass
  - `git diff --stat` shows changes only in `lib/board/answer*.ts` and their tests
  - Ask the eight example questions plus "is anyone there" against the running server (Playwright `fetch('/api/ask')` on a fresh session per question, reading the first `board` frame). Confirm the answers match the table. Record the results in Notes
  - Ask the maintainer to review before Group 2 if anything differs from the design

### Group 2: One word, no explanation

- [x] 7. Turn progress, farewell and the stream context
  - [x] 7.1 Create `lib/board/farewell.ts`
    - Export `FAREWELL_TEXT = "The séance has ended."` and `farewellVisible({ sessionStatus, initialStatus, goodbyeDone })`: false while `sessionStatus` is `open`, otherwise true when `initialStatus` is not `open` or `goodbyeDone` is true
    - Pure, no React imports
    - _Requirements: 9.2_
  - [x] 7.2 Write `lib/board/farewell.test.ts` and `farewell.property.test.ts`
    - Example cases for each status and flag, and a property over all 3 x 3 x 2 inputs: never visible while open, visible after reload of an ended session, visible after a live close only when `goodbyeDone`
    - Literals for the expected text (`The séance has ended.`)
    - _Requirements: 9.2, 8.5_
  - [x] 7.3 Add turn progress to `SeanceClient` and `SeanceStreamContext`
    - State `{ turn, replyAnswer: "none" | "spelling" | "done", goodbyeDone }`, derived as `progress.turn === turn ? progress : NONE`. No state set in render, no effect
    - `none` to `spelling` when an accepted `board` frame arrives before `done`. `spelling` to `done` on `markAnswerFinished("reply")` and when the stream fails (catch with `opened`). `goodbyeDone` on `markAnswerFinished("goodbye")`
    - Context gains `answerPhase`, `goodbyeDone` and `markAnswerFinished`
    - In `handleFrame`, ignore `chunk` frames (no dispatch) with a comment pointing to `design.md` section 2 (Route A). Leave `live-exchange.ts` untouched
    - _Requirements: 9.1, 9.4, 9.6, 10.4, 10.6, 7.6_

- [x] 8. The Spirit Log shows the question, the spirit and the word
  - [x] 8.1 Rewrite `components/seance/exchange-card.tsx`
    - Remove the `reply` prop and the "board spelled" line. Props: `question`, `spiritName`, `boardAnswer?`, `inProgress?`, `latest?: "live" | "recorded"`, `className?`
    - Board_Word: `<p data-board-word data-latest=…>` containing `<span className="sr-only">The board spelled: </span>` and the word; `font-heading`, `uppercase`, `text-3xl`, `tracking-[0.3em]` with `-mr-[0.3em]`, `text-foreground`, a plate (`rounded-md border px-4 py-2`) with `border-ember` for the latest and `border-border` otherwise, text-shadow from `var(--ember)`. Use `BOARD_SPELLED_PREFIX` for the hidden text. One text node, no per-letter elements
    - No plate and no error when `boardAnswer` is absent or empty (legacy exchange). Never fall back to a paragraph
    - In-progress card border `border-ember/60` instead of `border-primary`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.8, 8.3, 8.4_
  - [x] 8.2 Update `live-exchange-row.tsx`, `spirit-log-list.tsx`, `spirit-log-shell.tsx`
    - Live row passes `latest="live"` and `boardAnswer={live.boardAnswer}`; the list passes `latest="recorded"` to its first item only and drops `reply`
    - `SpiritLogShell` sets `data-live` and `data-pending` on its wrapper from the context (`pending` is `answerPhase === "spelling"`). Keep the empty-log message, ordering, cap and `aria-busy`
    - _Requirements: 7.6, 7.7_
  - [x] 8.3 ~~Add the two visibility rules to `app/globals.css`~~ Done without touching `globals.css`
    - Deviation, by instruction ("do not touch globals.css in this group"): the pending-word hiding is Tailwind group variants on the word itself (`group-data-[pending=true]/log:invisible`, and for the stored newest word `group-data-[pending=true]/log:group-data-[live=false]/log:invisible`) with `data-live` and `data-pending` on the `group/log` wrapper. Verified in a real browser: the word computes `visibility: hidden` while spelling and `visible` afterwards
    - Group 3 therefore has nothing to add to `globals.css` for this, and task 18.2's check for the two `data-pending` rules in the CSS is replaced by `exchange-card.test.tsx` (the classes) and the browser check
    - _Requirements: 7.6, 15.7_

- [x] 9. The board stops rendering the paragraph
  - [x] 9.1 Rework `components/seance/board.tsx`
    - Remove `PoeticReveal`, `ApparitionText`, the local `Progress` state, `replyDone`, `finalDone`, `lastLive` handling that only served the reveal, and the `reply` and `finalText` reads
    - `finalAnswerReleased = answerPhase === "done" ? finalAnswer : null`. `active` is `sequenceActive` only. `onSequenceFinished` calls `markAnswerFinished("reply" | "goodbye")`
    - Live region keeps `aria-live="polite"`: the sr-only `The board spelled: <ANSWER>` appears once the sequence finishes, for the reply and for GOODBYE; the sr-only `FAREWELL_TEXT` appears when `farewellVisible` is true. Never `display: none` or `aria-hidden`
    - Keep "The board waits in silence." while no answer exists and no error, and keep the error line
    - Keep `useSoundEngineEvents` wiring unchanged
    - _Requirements: 8.1, 8.2, 9.1, 9.4, 9.6, 10.6_
  - [x] 9.2 Delete `components/seance/poetic-reveal.tsx` and `apparition-text.tsx`
    - First run `grep -rn "poetic-reveal\|apparition-text\|PoeticReveal\|ApparitionText" app components lib` and confirm no importer other than the old `board.tsx` remains
    - Keep `lib/board/reveal*.ts`, the reveal constants in `timing.ts` and the sound `word` event (dormant, tested)
    - _Requirements: 9.1, 10.4, 10.5_

- [x] 10. Farewell line next to the back link
  - [x] 10.1 Extract `components/seance/seance-header.tsx` (Server Component)
    - Move the `<header>` of `app/seance/page.tsx` (back link, `SoundToggle`, `h1`) into it with an optional `status` slot placed beside the link. Same classes, so the layout does not change
    - _Requirements: 9.2_
  - [x] 10.2 Create `components/seance/seance-status-line.tsx` (client)
    - Reads the context, calls `farewellVisible`, renders `FAREWELL_TEXT` as `text-sm text-muted-foreground` with a Phosphor icon, not a live region. Renders nothing otherwise
    - _Requirements: 9.2, 8.1_
  - [x] 10.3 Wire it
    - `app/seance/page.tsx`: render `<Suspense fallback={<><SeanceHeader /><SeanceSkeleton /></>}><SeanceSession /></Suspense>`
    - `SeanceSession`: render `<SeanceHeader status={<SeanceStatusLine />} />` inside `SeanceClient`, before the layout
    - Check there is no layout shift between the fallback and the resolved page (same header markup)
    - Run `npx prettier --write` on the changed `.ts` and `.tsx` files
    - _Requirements: 9.2_

- [x] 11. Update the Group 2 tests
  - [x] 11.1 Rewrite `exchange-card.label.property.test.ts` for the Board_Word
    - Properties: the word appears once, escaped, only for a non-empty `boardAnswer`; legacy exchanges render identically to omitting the prop; no entry contains paragraph text; the visible markup has no "The board spelled" outside an `sr-only` element
    - Reason: the label became a hidden prefix and the paragraph is gone
    - _Requirements: 7.1, 7.2, 7.3, 7.5, 8.5_
  - [x] 11.2 Create `components/seance/exchange-card.test.tsx`
    - Example tests: question, spirit name and word only; the word has the larger size class than the question; the latest word has `border-ember`; the hidden prefix is `sr-only`
    - _Requirements: 7.1, 7.4, 8.3, 17.3_
  - [x] 11.3 Update `board.liveregion.property.test.ts`
    - Change: the answer text is sr-only, appears once after the sequence finishes, and no reply words follow. Add the farewell text after GOODBYE
    - Reason: the reveal is gone and the label is hidden
    - _Requirements: 8.1, 8.2, 8.5_
  - [x] 11.4 Review `board-sound.test.tsx`, `haunting-wiring.test.tsx`, `seance-atmosphere.test.tsx`, `board.skip.property.test.ts`, `poetic-reveal.pacing.property.test.ts`, `seance-client.cancellation.property.test.ts`
    - Run each. Change only the assertions that name removed markup or the reveal, and list every change here with its reason. The last three import `lib` modules only and are expected to pass unchanged. The word-tick assertions in `board-sound.test.tsx` already expect no tick and stay
    - _Requirements: 11.6_
  - [x] 11.5 Add a context test for `TurnProgress`
    - Rendering `SeanceClient` with a fake stream: `spelling` after the board frame, `done` after the sequence finishes or the stream fails, reset on a new turn, and `pending` hides only the latest word
    - _Requirements: 7.6, 9.4_

- [x] 12. Documentation for Group 2
  - [x] 12.1 `README.md`
    - Rewrite the intro, the flow bullets and the Streaming bullet so they no longer promise a poetic reply or a word-by-word reveal. The board spells one word and the log shows it
    - **Honest note (required):** add a line under the limitations or "How the specs changed the code" section stating that the paragraph rendering path (the `PoeticReveal` reveal code in `lib/board/reveal*.ts` and its timing constants) is kept but unused, and that the stream still sends `chunk` frames that the client ignores
    - **Word tick (required):** `grep -n -i "tick\|word by word\|word-by-word" README.md`. Anywhere the README mentions the word tick or per-word sounds, state that it no longer plays, because the reveal that fired it is no longer rendered. The sound bullet that lists "dead air ducking" stays accurate and needs no change
    - _Requirements: 11.1_
  - [x] 12.2 `seance-sound-design` spec
    - Run `grep -n -i "word tick\|onWordRevealed\|PoeticReveal\|Poetic_Reveal" .kiro/specs/seance-sound-design/*.md` and amend every hit in `requirements.md`, `design.md` and `tasks.md`: the introduction paragraph and the "only permitted addition" sentence about `onWordRevealed`, the glossary entries for Poetic_Reveal and One_Shot_Voice/Event_Sound (keep the word tick as an engine capability), Requirement 5.6 (word tick), the design's event table row, the `PoeticReveal` section, the sequence description (the reveal no longer follows the board answer), and optional task 5.6
    - Mark each changed criterion "superseded by `spirit-voices` Requirement 9 and `design.md` section 2: the paragraph is no longer rendered, so the word tick no longer plays. `playWordTick` and the `word` event stay in the engine and its tests, dormant". Do not delete the text
    - State that the dead-air duck is unaffected (keyed to hesitation voices)
    - _Requirements: 11.4_
  - [x] 12.3 `ouija-board-behavior` spec
    - Amend and mark superseded, with the reason, the items listed in Requirement 11.3: the Introduction and Glossary (`Poetic_Reply`, `Apparition_Text`, `Poetic_Reveal`, `Reveal_Word`, `Reveal_Interval`, `Reveal_Duration`), Requirement 3 (list sizes and categories), Requirement 6 (chunk frames kept but ignored), Requirements 8.8 to 8.10, Requirement 10, Requirements 11.3 to 11.5 (the label), Requirement 14.2 and Requirement 16, plus the matching `design.md` and `tasks.md` parts
    - _Requirements: 11.3_
  - [x] 12.4 Steering documents
    - `.kiro/steering/product.md`: flow step 3, the stream protocol note (chunks sent, ignored by the client), the Spirits section (twelve categories, own-name) and the sound paragraph (no word tick)
    - `.kiro/steering/structure.md`: remove `PoeticReveal` from the component list, add `seance-header`, `seance-status-line`, `farewell.ts`
    - `.kiro/steering/seance-conventions.md`: update the streaming section so `chunk` frames are described as ignored by the client
    - _Requirements: 11.2_

- [x] 13. Checkpoint 2: one word
  - `npm run typecheck`, `npm run lint`, `npx vitest --run`: all pass. Compare the counts with the baseline and explain every changed or removed test in Notes
  - `git diff --stat`: no changes under `app/api`, `lib/stream`, `lib/session`, `lib/provider`, `lib/spirits`, `lib/sound`
  - Browser check at 1440x900 and a narrow width on the running server: the log shows only the question, the spirit name and the word; the word is the largest element; the word stays hidden until the planchette stops, then appears; no visible "The board spelled"; Skip works and disappears when nothing is moving
  - Play a full closing (ask ten questions via `fetch`, then reload): GOODBYE spells, then `The séance has ended.` appears beside the back link; on reload it appears at once; "Begin a new séance" works
  - Read the live region text in the accessibility snapshot: it contains `The board spelled: <ANSWER>` and the farewell text
  - Ask the maintainer to review before Group 3

### Group 3: Darker UI

- [x] 14. Capture the "before" numbers
  - [x] 14.1 Write a throwaway sampler
    - Create `.sample-tmp.mjs` in the project root (so `sharp`, already installed through Next, resolves). It reads a PNG and prints OKLCH L along the gap rows y=740 and y=880 at x = 20, 136, 400, 700, 860, 1000, 1222, 1300, 1420. Delete it when Group 3 is done. It is never committed
    - _Requirements: 12.4_
  - [x] 14.2 Capture baselines
    - Screenshots at 1440x900 and 1280x800, at veil 100 and veil 10 (spend questions with `fetch`), saved under `.kiro/specs/spirit-voices/`. Print the "before" max minus min of L per row
    - _Requirements: 12.1, 12.4_

- [x] 15. Theme tokens (`.dark` block of `app/globals.css`)
  - [x] 15.1 Apply the token table of `design.md` section 5.1
    - Targeted replacements, one declaration at a time: `--background`, `--foreground` (unchanged), `--card`, `--popover`, `--sidebar`, `--muted`, `--accent`, `--sidebar-accent`, `--secondary`, `--muted-foreground`, `--border`, `--sidebar-border`, `--input`, `--primary`, `--ring`, `--glow`, `--veil`, `--haunt-shade`. Colours stay in `oklch(L C H)` form so the contrast tests still parse them
    - Add `--ember: oklch(0.52 0.19 27)` to `.dark` and `--color-ember: var(--ember)` to `@theme inline`
    - Leave `:root`, the chart tokens, `--destructive`, `--primary-foreground` and `--card-foreground` as they are
    - Do not run Prettier. Run `git diff app/globals.css` and confirm only these lines changed
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.7, 13.8, 13.9, 15.7_
  - [x] 15.2 Run `npx vitest --run lib/contrast.test.ts lib/atmosphere` and read the output
    - Expected: everything passes. A failure here means a token needs adjusting, not the threshold
    - _Requirements: 14.1, 14.2_

- [x] 16. Fog, glow layers and the log panel
  - [x] 16.1 `seance-atmosphere.tsx`: fog blob classes `opacity-70` to `opacity-30` and `opacity-40` to `opacity-15`. `veilAtmosphere` untouched
    - _Requirements: 13.5, 13.6_
  - [x] 16.2 `veil-atmosphere.tsx`: blob opacities 25, 15, 20 to 10, 6, 8, and blob 2 from `var(--chart-3)` to `var(--ember)`. Keep the `vignette` prop and its behaviour
    - _Requirements: 13.5, 12.3_
  - [x] 16.4 (added) Fix the vignette box, the actual cause of the hard-edged band
    - `.vignette-layer`: `inset: -50%` becomes `inset: 0` and the `transform: scale()` is removed, so the box always fills the viewport at every veil. The tighter look comes from the gradient radius: `radial-gradient(ellipse calc(var(--haunt-vignette-scale, 1) * 100%) calc(... * 100%) at center, transparent var(--haunt-vignette-clear), var(--haunt-shade) 100%)`. `--haunt-vignette-scale` is registered with `@property` (`<number>`, initial 1, not inherited) and listed in the transition, so the radius still eases over 1.4 s. The reduced-motion `transition: none` still applies. One vignette, the 0.22 cap and the controls at `z-30` are unchanged
    - `lib/atmosphere/css.test.ts`: the transform assertion became a radius assertion; new tests pin `inset: 0`, no transform, scale, size or clip properties on the layer, and the single `@property` registration; the transition test allows `--haunt-vignette-scale`
    - _Requirements: 12.1, 12.3, 15.1, 15.3, 15.4_
  - [x] 16.3 `seance-layout.tsx`: log panel `lg:bg-card/40 lg:backdrop-blur-sm` to `lg:bg-background/60` with no blur. Keep border, padding, sticky, max-height and scrolling. `board.tsx` section `bg-card/80` to `bg-card`. `question-form.tsx` field `bg-card/50` to `bg-card`
    - Keep the controls at `z-30`
    - Run `npx prettier --write` on the changed `.tsx` files
    - _Requirements: 12.3, 12.5, 15.5_

- [x] 17. Red that grows with the veil
  - [x] 17.1 Raise the glow tint
    - `lib/atmosphere/mapping.ts`: `GLOW_TINT_MAX_PCT` from 40 to 85. Update the literal in `mapping.property.test.ts` and `mapping.test.ts` (Reason: the tint constant changed, as approved; the tests state the literal on purpose)
    - `app/globals.css`: in `.board-candle`, mix toward `var(--ember)` instead of `var(--destructive)` (single-declaration edit)
    - `lib/atmosphere/contrast.test.ts`: read `ember` instead of `destructive` for the tinted colour (Reason: the glow now tints toward `--ember`)
    - _Requirements: 13.7, 15.2_
  - [x] 17.2 `veil-meter.tsx`: set `--meter-tint` from `veilToIntensity(value)` as a percentage on the meter. Bar gradient and glow use `color-mix(in oklab, var(--primary), var(--ember) var(--meter-tint))`. The `thin` state swaps `destructive` for `ember` classes and keeps `veil-thin`. Implement the colour through a `.veil-meter-bar`-scoped rule or utility, not a hard-coded colour
    - _Requirements: 13.7_
  - [x] 17.3 Confirm the vignette stays AA after the tint change (required)
    - Run `npx vitest --run lib/atmosphere/contrast.test.ts lib/atmosphere/mapping.test.ts lib/atmosphere/mapping.property.test.ts lib/atmosphere/css.test.ts`
    - Verify explicitly, and note the numbers in Notes: `VIGNETTE_ALPHA_CAP` is still 0.22 or lower and `vignetteOpacity(1)` does not exceed it; "text under the vignette at its strongest" passes for all five foreground and surface pairs with the new `--haunt-shade`; "board text under the glow" passes for `glow` and for the tinted colour at 85%, for `foreground` at peak and for `muted-foreground` at the nearest slot; and the 4.5:1 threshold in the test files is unchanged (`git diff` on those files shows no lowered threshold)
    - If any case fails, adjust the token or the tint, never the cap or the threshold
    - _Requirements: 14.1, 14.2, 14.3, 15.3_
  - [x] 17.4 Add the new contrast cases
    - `lib/contrast.test.ts`: rename the two "board spelled label" rows to the Board_Word (muted-foreground rows stay), add `foreground` on `card` for the Board_Word plate, add `glow` on `card` (the board's decorative spirit name uses `text-glow`), and add `ember` against `card` and `background` at 3:1 for non-text UI
    - Reason: new pairs introduced by the Board_Word and `--ember`. No existing expectation is lowered
    - The "text over the fog at veil 0" test keeps its 0.7 and 0.4 multipliers, which are now conservative
    - _Requirements: 14.3, 14.4, 14.5_

- [x] 18. CSS and wiring tests that read the shipped `globals.css`
  - [x] 18.1 Create `lib/atmosphere/theme.test.ts`
    - Using `parseCss` and `darkToken`: `.dark` `--background` has L at most 0.10 and C at most 0.02; `--card`, `--popover`, `--sidebar` have L at most 0.15 and at least 0.02 above the background; `--border` alpha at most 7%; `--ember` exists with hue between 20 and 35; `--primary` is violet (hue 280 to 300) with chroma at most 0.15
    - Literal bounds, no imported constants
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.7, 17.4_
  - [x] 18.2 Fog and structure checks
    - Source test: the fog blob classes in `seance-atmosphere.tsx` are at most `opacity-30` and `opacity-15`; the three `veil-atmosphere.tsx` blobs are at most `opacity-12` equivalents (10, 6, 8). Exactly one `.vignette-layer` rule block, exactly one `haunt-flicker` keyframes block, the reduced-motion block still lists `.animate-flicker`, `.animate-drift`, `.animate-pulse-glow`, `.animate-planchette`, `.animate-breathe`, `.animate-fog`, `.apparition-char`, `.board-candle`, `.board-glitch`, `.vignette-layer` and `.fog-layer`. The two `data-pending` rules exist
    - Existing `single-vignette.test.ts`, `seance-atmosphere.test.tsx` and `haunting-wiring.test.tsx` pass
    - _Requirements: 13.5, 15.1, 15.2, 15.4, 15.5, 15.6, 17.4_
  - [x] 18.3 Manual mutation checks (`tech.md` practice)
    - For each new test: break the source in one targeted way (raise `--background` lightness, restore `bg-card/40` on the log panel, drop `--ember`, raise a fog blob opacity, remove `aria-hidden` from the vignette, remove the `data-pending` rule, change `own-name` to a different name, remove the `escape` override), run the suite, confirm it fails, restore the file, confirm with `git diff`. List survivors and explain each as a test gap or an equivalent mutant
    - _Requirements: 17.5_

- [x] 19. Acceptance: the gap-row re-sample (required)
  - [x] 19.1 Re-run the sampler of task 14 on the finished page
    - Same four conditions as the baseline: 1440x900 and 1280x800, veil 100 and veil 10. Use the running server and Playwright screenshots
    - **Pass criterion:** on the gap rows y=740 and y=880, the maximum minus the minimum OKLCH L between the left page margin and the centre of the former band is at most 0.02 in all four conditions
    - Record the before and after table in Notes. If a condition misses, lower the blob opacities again (task 16) rather than add a masking layer, and re-run task 17.3 and this task
    - _Requirements: 12.4_
  - [x] 19.2 Confirm the log panel is still a panel
    - At 1440 wide the log section still shows its border, stays sticky and scrolls on its own, and no lighter slab sits behind it (sample inside the panel and just outside it; difference at most 0.02 L)
    - _Requirements: 12.3, 12.5_
  - [x] 19.3 Confirm the red follows the veil
    - Screenshots at veil 100, 50 and 10 show the board glow, vignette edge and meter drifting from violet toward red, with violet still on buttons and the focus ring. Save them next to the spec
    - _Requirements: 13.7_

- [x] 20. Final documentation and cleanup
  - [x] 20.1 `haunting-atmosphere` spec
    - Amend, with the reason, Requirement 2.3 (the vignette shade is now a very dark red, not near-neutral), Requirement 3.8 (tint toward `--ember`, 85%), Requirement 8 (token and contrast expectations that changed) and the matching `design.md` and `tasks.md` notes. Mark superseded, do not delete
    - _Requirements: 11.5_
  - [x] 20.2 `README.md` and steering
    - Update the theme sentence ("the page darkens at the edges") for the red shift, and the `tech.md`/`seance-conventions.md` lines that name the glow tint token if they do
    - _Requirements: 11.1, 11.2_
  - [x] 20.3 Delete `.sample-tmp.mjs` and any other temporary file. Keep the screenshots and sampling notes under `.kiro/specs/spirit-voices/`

- [x] 21. Checkpoint 3: done
  - `npm run typecheck`, `npm run lint`, `npm run build`, `npx vitest --run`: all pass
  - `git diff app/globals.css` shows only the intended declarations (tokens, `--color-ember`, `.board-candle` mix, the two visibility rules). No reformatting. Prettier was not run on it
  - `git diff --stat`: nothing under `app/api`, `lib/stream`, `lib/session`, `lib/provider`, `lib/spirits`, `lib/sound`, `lib/board/atmosphere.ts`
  - Verify against `requirements.md`, one line each in Notes: Requirements 1 to 18. State any criterion not verified and why
  - Ask the eight example questions in the running app once more and confirm the answers
  - Ask the maintainer to review

## Notes

- Baseline test counts (task 1.1): typecheck and lint clean; 46 test files, 328 tests pass. After Group 1: 48 files, 392 tests pass.
- Test changes and reasons:
  - Group 1, `answer-lists.test.ts`: rewritten for 12 categories, 8+ entries (10+ generic), own-name literals, 3+ unique entries per list, no old filler. Reason: lists and categories changed.
  - Group 1, `answer.norepeat.property.test.ts`: category question table extended to the 12 categories, `who are you` replaced by `who is it` for `person` (it is now own-name), own-name exempt, one own-name repeat test added. Reason: approved own-name exemption.
  - Group 1, task 4.1: `answer.yesno.property.test.ts` only tests `isYesNoQuestion`; no hash-parity property existed there, so it needed no change. Parity is covered in the new `answer.property.test.ts`.
  - Group 1, task 4.3: slang and new-category words added to the generators of `answer.determinism`, `answer.goodbye` and `answer.shape` property tests. `answer.validation` tests `isValidBoardAnswer` only and was not changed.
  - Added `answer.property.test.ts` (16 properties/tests) and `answer.examples.test.ts` (39 tests).
- Sampling results before and after (task 14 and 19): see `.kiro/specs/spirit-voices/g3/acceptance-results.md`. Summary: gap row spread at most 0.0045 L (was up to 0.041), edge and corner spread at most 0.0033 L at veil 10 and 0 (was 0.126 to 0.130), no edge or corner sample lighter than the page, at 1440x900 and 1280x800.
- Group 2 findings and notes:
  - After Group 2: 51 test files, 413 tests pass (Group 3: 52 files, 450 tests); typecheck and lint clean; Prettier clean on all `.ts` and `.tsx`. `npm run build` was not run in Group 2, because it writes into the `.next` directory used by the running dev server. It is part of Checkpoint 3.
  - Group 2 test changes: `board.liveregion.property.test.ts` rewritten (stateful harness, sr-only answer, GOODBYE then farewell, reload case); `exchange-card.label.property.test.ts` rewritten for the word; new `exchange-card.test.tsx`, `farewell.test.ts`, `turn-progress.test.ts`; `board-sound`, `haunting-wiring` and `seance-atmosphere` tests only gained the three new context fields. `poetic-reveal.pacing`, `board.skip` and `seance-client.cancellation` tests import `lib` only and pass unchanged.
  - **New finding for Group 3 (task 14 and 19): the hard-edged band.** At veil 0 the screenshot shows a darker rectangle with hard edges. `.vignette-layer` measures 144 to 1296 by 90 to 810 at 1440x900 (`transform: scale(0.4)` of a 2880x1800 layer, opacity 0.22). Because the layer is only `inset: -50%`, once the scale drops below 0.5 (veil about 16 or less) its own box is smaller than the screen. The gradient ends at full shade at the box edge, and nothing is drawn outside it, so the screen outside the box is lighter. That matches the reported band (about 136 to 1222 at 1440, likely captured mid-transition, since the layer transitions over 1.4 s). It did not show in the veil 80 to 100 measurements. Group 3 must fix this at the source (the layer must still cover the viewport at its smallest scale) while keeping one vignette, the 0.22 alpha cap and the tighter look at low veil
- Mutation survivors:
  - Group 1 (manual, against `lib/board/answer*.ts`): 9 mutants tried (escape override flipped, presence override dropped, slang `r` disabled, own-name after person, `name` back in person, own-name list wrong word, entry over 12 characters, `how` before `harm`, `person` before `how`/`stay`). All killed after one test was added for `why`/`how` against the earlier categories. Equivalent mutant: replacing `list.length > 1 &&` with `true &&` in the no-repeat guard survives, because with a one-entry list `(0 + 1) % 1` is 0 again, so behaviour is identical. The guard stays for clarity.
  - Group 2 (manual): 8 mutants killed (word loses the pending-hide class, prefix not sr-only, live announcement not sr-only, farewell ignoring GOODBYE, farewell shown while open, `data-pending` never set, board-accepted reopening a finished answer, GOODBYE released before the reply). No survivors.
  - Group 3 (manual, scripted in bash with real backups): 21 mutants against the CSS and component wiring (lighter page background, lighter card, brighter border, `--ember` removed, bright primary, shade lighter than the page, vignette box `inset: -50%`, vignette `transform: scale`, `@property` unregistered, candle tint toward `--destructive`, thin-veil overlay back to glow, tint back to 40, brighter fog blob, fog blob spilling past the edge, orange glow blob, brighter glow blob, log panel slab restored, translucent board, translucent question field, translucent skeleton, newest word losing its ember border). One survivor on the first pass (the newest word's ember border had no test); a test was added and the mutant is now caught. No survivors. A first, zsh-based run of this harness did not restore files between mutants (no backups were made), so its results were discarded, the files were restored from known good copies and verified by the full suite, and the checks were redone.
  - Group 3 changes to the plan, all measured: (1) the real cause of the hard-edged band is the vignette box, not a fog or panel layer (task 16.4). (2) On a near-black page, even a faint light blob lifts the sampled L a lot, because L is a cube root of linear light (8% of a light violet lifts L from 0.09 to about 0.30). So the ambient glow blobs in `SeanceAtmosphere` and `VeilAtmosphere` were moved inside the viewport, away from the screen edges and the board/meter gap, and halved or more in opacity (10 / 6 / 8 and 30 / 15), instead of only being dimmed. (3) The shade token is `oklch(0.06 0.04 25)`, not the designed `0.08 0.05 25`: at 0.08 the red tint made edge pixels 4,2,3 against the page's 3,2,4, which read as slightly lighter. (4) The page background renders as 8-bit 3,2,4, so one step is about 0.013 L; the sampler compares against that rendered value. (5) `--veil` is `0.24 0.03 300` (design said 0.20) so the meter track reads against the card. (6) The bottom edge strip is sampled only in the left column and the right margin, because the Spirit Log runs below the fold at scroll 0. (7) The veil screenshots are at veil 100, 20, 10 and 0 (not 50). (8) `--haunt-shade` and the tint tests are in `lib/atmosphere/css.test.ts` and `mapping.test.ts`.
- Dormant code kept on purpose (Route A): `lib/board/reveal.ts`, `reveal-schedule.ts`, the reveal constants in `lib/board/timing.ts`, `playWordTick` and the `word` event in `lib/sound` and `use-sound-engine-events.ts`, the `reply-chunk` and `final-chunk` reducer actions, the `chunk` frames and their server pacing, `Exchange.reply` and `Session.finalMessage`. A later change can remove them together with the protocol.
