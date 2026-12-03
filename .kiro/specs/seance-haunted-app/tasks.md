# Implementation Plan: Séance Haunted App

## Overview

Implementation is TypeScript on Next.js 16.4.6 (App Router, React 19), following the repository steering files (Server Components by default, Tailwind v4, shadcn/ui via the CLI, Prettier: no semicolons, double quotes, `@/` alias). Before writing any Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (see `AGENTS.md`). Do not remove the `nextjs-agent-rules` block from `AGENTS.md`.

Order of work: test tooling first (Requirement 1), then Cache Components configuration (design section "Cache Components and Suspense Boundaries"), then the pure libraries (catalog and cached catalog, engine, chunker, frames, provider, session store, live-exchange reducer), then the two Route Handlers, then the UI (Veil_Screen, Seance_Screen). Each step is wired into the previous ones before the next begins. Every correctness property from the design is its own optional sub-task placed next to the code it tests.

Cache Components rules that apply to every task after task 2: `cacheComponents: true` is on, so no file under `app/` exports `dynamic`, `runtime`, `revalidate`, `fetchCache` or `experimental_ppr`; every `await cookies()` and every Session_Store read happens inside a `<Suspense>` boundary, with the cookie read before the store read; nothing inside a `"use cache"` scope reads cookies, headers or the Session_Store; server code reads the Spirit_Catalog only through `lib/spirits/cached-catalog.ts`, while engine, provider and property tests import `lib/spirits/catalog.ts` directly.

Test files: each property sub-task writes its own test file next to the module under test (for example `lib/session/store.roundtrip.test.ts`) so that parallel tasks never edit the same file. Route Handler tests use the `// @vitest-environment node` docblock and mock `next/headers` with `vi.mock`. Component tests use jsdom and Testing Library. The async `SpiritLog` and `SeanceSession` Server Components are not rendered in Vitest (Next.js Vitest guide); their data logic, `SpiritLogList`, and source-level structure checks are tested instead.

Long-running processes: do not start `next dev` from an automated task. `npm run build` is the automated check. Any dev-server check is a manual step for the user.

## Tasks

- [x] 1. Install and configure test tooling (must be done before any other work)
  - [x] 1.1 Install Vitest, fast-check, and the Next.js-documented test dependencies, and configure them
    - Read `node_modules/next/dist/docs/01-app/02-guides/testing/vitest.md` first
    - `npm install -D vitest fast-check @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom @testing-library/jest-dom @testing-library/user-event vite-tsconfig-paths`
    - Create `vitest.config.mts` with `tsconfigPaths()` and `react()` plugins, `environment: "jsdom"`, `setupFiles: ["./vitest.setup.ts"]`, and `include` for `**/*.test.{ts,tsx}` excluding `node_modules` and `.next`, so the `@/` alias resolves as in application code
    - Create `vitest.setup.ts` that imports `@testing-library/jest-dom/vitest`, registers Testing Library `cleanup` after each test, and calls `fc.configureGlobal({ numRuns: 100 })` so every property runs at least 100 cases
    - Add the script `"test": "vitest --run"` to `package.json` (single run, no watch mode); keep existing scripts unchanged
    - Make sure `tsconfig.json` type-checks the config and test files, and that `npm run typecheck` and `npm run lint` still pass
    - _Requirements: 1.1, 1.2, 1.3, 1.5_

  - [x] 1.2 Add a smoke test that proves the tooling works
    - Create `lib/tooling.test.ts` with a trivial Vitest test, an import through the `@/` alias (for example `cn` from `@/lib/utils`), and a trivial fast-check property that asserts it ran with the configured number of runs
    - Run `npm run test` and confirm exit status 0
    - _Requirements: 1.3, 1.4, 1.5_

- [x] 2. Enable Cache Components and verify the starter app still builds
  - [x] 2.1 Enable `cacheComponents` in `next.config.ts`, then verify with `npm run build`
    - Read `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/cacheComponents.md`, `01-app/01-getting-started/08-caching.md`, `01-app/02-guides/streaming.md` and `01-app/02-guides/migrating-to-cache-components.md` first
    - Update `next.config.ts` (currently an empty config) to export `{ cacheComponents: true, partialPrefetching: true }` typed as `NextConfig`, exactly as in the design section "Cache Components and Suspense Boundaries", subsection 1; `partialPrefetching` is set explicitly so no warning is logged
    - Do not add `dynamic`, `runtime`, `revalidate`, `fetchCache` or `experimental_ppr` exports anywhere under `app/`
    - Automated check: run `npm run build`; it must succeed and the printed route table must list `/` (the starter page from `app/page.tsx`) as prerendered or partially prerendered, with no blocking route error
    - If the build reports uncached data or a Request-time API accessed outside `<Suspense>` (for example in `app/layout.tsx`, `app/page.tsx` or `components/theme-provider.tsx`), fix it as the design prescribes: move the read inside a `<Suspense>` boundary close to the read, or remove it. Do not "fix" it with `export const dynamic`, `instant = false`, or by adding `"use cache"` around request data
    - Run `npm run typecheck` and `npm run lint` and confirm both still pass
    - Manual check (for the user, not an automated step): start `npm run dev` in a terminal, open `http://localhost:3000/`, and confirm the starter page renders without an error overlay. Report this manual step in the task notes; do not start the dev server from the task
    - _Requirements: 11.4, 11.5, 2.2_

  - [ ]* 2.2 Write a test for the Next.js configuration
    - File `next.config.test.ts` (`// @vitest-environment node`): the default export has `cacheComponents: true` and an explicit boolean `partialPrefetching`
    - _Requirements: 11.5_

  - [ ]* 2.3 Write a source-scan test that forbids segment config exports
    - File `app/segment-config.test.ts` (`// @vitest-environment node`): scan every `.ts` and `.tsx` file under `app/` and assert that none exports `dynamic`, `runtime`, `revalidate`, `fetchCache` or `experimental_ppr`
    - _Requirements: 11.5_

- [x] 3. Implement the Spirit_Catalog
  - [x] 3.1 Create the Spirit types and catalog in `lib/spirits/catalog.ts`
    - Plain data and types module with no Next.js imports, so engine, provider and property tests can import it directly
    - Define `ReplyTemplate` (id, text, optional category `love | death | future | generic`) and `Spirit` (id, name, era, personality, script, finalMessage); keep `Spirit` and `ReplyTemplate` serializable (strings, string arrays, plain objects only)
    - Define exactly three Spirits in `SPIRITS` with non-empty name, era, and personality, each with at least 8 distinct templates (including `generic` and the love, death, and future categories), ids namespaced per Spirit so scripts are disjoint, and one non-empty `finalMessage` that appears in no script
    - Export a `getSpiritById` helper
    - Keep keyword `RegExp` maps out of this module (they belong to `lib/spirits/engine.ts`)
    - _Requirements: 2.1, 6.1, 6.3, 13.2_

  - [x] 3.2 Create `lib/spirits/cached-catalog.ts` with `"use cache"` and `cacheLife`
    - Read `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-cache.md` and `.../04-functions/cacheLife.md` first
    - Export `async function getSpirits(): Promise<readonly Spirit[]>` and `async function getSpirit(spiritId: string): Promise<Spirit | undefined>`, each beginning with the function-level `"use cache"` directive and calling `cacheLife("max")`, returning data from `SPIRITS` as in the design section "Spirit_Catalog is cached with `use cache`"
    - No `cookies()`, `headers()`, Session_Store, time or randomness inside these functions, and no argument other than the one `string`
    - This is the only module server code (pages, Route Handlers) uses to read the catalog
    - Run `npm run build` to confirm the module compiles under Cache Components
    - _Requirements: 2.1, 2.2, 11.5_

  - [ ]* 3.3 Write unit tests for the catalog
    - File `lib/spirits/catalog.test.ts`: exactly 3 Spirits with non-empty fields, unique ids, at least 8 templates per script, no template id or text shared across Spirits, exactly one non-empty `finalMessage` per Spirit that is not in any script
    - _Requirements: 2.1, 6.1, 6.3, 13.2_

  - [ ]* 3.4 Write a source-scan test for the cached catalog
    - File `lib/spirits/cached-catalog.test.ts` (`// @vitest-environment node`): read the source of `lib/spirits/cached-catalog.ts` and assert that `getSpirits` and `getSpirit` are async, begin with the `"use cache"` directive, call `cacheLife("max")`, take no argument other than a `string`, and that the module imports nothing from `next/headers` or `lib/session/*` and uses no `Date`, `Math.random` or `crypto`
    - Also scan the repository source (excluding `node_modules`, `.next` and test files) and assert that no file containing a `"use cache"` directive imports `cookies`, `headers` or the Session_Store
    - Assert that `lib/spirits/engine.ts` and `lib/provider/*` import `catalog.ts` and not `cached-catalog.ts`
    - _Requirements: 11.5, 2.1_

- [x] 4. Implement the Spirit_Engine
  - [x] 4.1 Create `lib/spirits/engine.ts`
    - `selectReply(spirit, question)`: case-insensitive keyword scan per category; deterministic choice from the matching tagged subset using a stable hash of the question; fall back to a `generic` template
    - `computeVeilThickness(exchangeCount)`: `Math.max(0, 100 - exchangeCount * 10)`
    - _Requirements: 6.2, 6.4, 6.5, 9.1, 9.2, 9.5, 9.6_

  - [ ]* 4.2 Write property test for script membership
    - File `lib/spirits/engine.membership.test.ts`
    - **Property 2: Replies are drawn only from the bound Spirit's script**
    - **Validates: Requirements 5.6, 6.2**

  - [ ]* 4.3 Write property test for the veil curve
    - File `lib/spirits/engine.veil.test.ts`
    - **Property 17: Veil_Thickness curve is a pure, bounded, non-increasing, threshold function of exchange count**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6**

  - [ ]* 4.4 Write property test for keyword routing
    - File `lib/spirits/engine.keywords.test.ts`
    - **Property 28: Keyword categories route to tagged templates; unmatched questions get generic templates**
    - **Validates: Requirements 6.4, 6.5**

- [x] 5. Implement the Stream_Chunker and Stream_Frame codec
  - [x] 5.1 Create `lib/stream/chunker.ts`
    - `chunkText(text)` returns `Array.from(text)` so each chunk is exactly one Unicode code point
    - _Requirements: 4.3, 4.4_

  - [x] 5.2 Write property test for the concatenation round trip
    - File `lib/stream/chunker.roundtrip.test.ts`
    - **Property 8: Stream_Chunker concatenation round trip**
    - **Validates: Requirements 4.3**
    - _Requirements: 12.2_

  - [x] 5.3 Write property test for the one-code-point invariant
    - File `lib/stream/chunker.codepoint.test.ts`, using `fc.string({ unit: "binary" })` and each Spirit `finalMessage`
    - **Property 9: Stream_Chunker is one-code-point and surrogate-safe**
    - **Validates: Requirements 4.4**
    - _Requirements: 12.2_

  - [x] 5.4 Create `lib/stream/frames.ts`
    - Types `Segment`, `ChunkFrame`, `DoneFrame`, `StreamFrame`
    - `encodeFrame(frame): Uint8Array` as one newline-delimited JSON line
    - `decodeFrames(buffer): { frames, rest }` that accumulates partial lines across arbitrary read boundaries
    - _Requirements: 4.11, 4.12_

  - [x] 5.5 Write property test for the frame round trip
    - File `lib/stream/frames.roundtrip.test.ts`, with generated frame sequences of both segments and `done` frames, delivered split at arbitrary boundaries
    - **Property 7: Stream_Frame round trip**
    - **Validates: Requirements 4.11, 4.12**
    - _Requirements: 12.4_

- [x] 6. Implement the SpiritProvider abstraction
  - [x] 6.1 Create the provider interface, ScriptedSpiritProvider, and provider selection
    - `lib/provider/types.ts`: `SessionContext` and `SpiritProvider` (`reply` and `closing`, both returning `AsyncIterable<string>`)
    - `lib/provider/scripted-provider.ts`: `reply` yields `selectReply(...).text`; `closing` yields the Spirit's `finalMessage`; no network calls; imports `lib/spirits/catalog.ts` and `lib/spirits/engine.ts` only
    - `lib/provider/index.ts`: exports the configured provider (default `ScriptedSpiritProvider`) so Route Handlers depend only on the interface; no LLM client library or credentials
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.7, 5.8, 5.9_

  - [ ]* 6.2 Write property test for determinism and non-empty replies
    - File `lib/provider/scripted-provider.determinism.test.ts`
    - **Property 27: ScriptedSpiritProvider is deterministic and always non-empty**
    - **Validates: Requirements 5.4, 5.5**

  - [ ]* 6.3 Write property test for the Final_Message pipeline
    - File `lib/provider/scripted-provider.final.test.ts`: for each Spirit, `closing` then `chunkText`, `encodeFrame`, `decodeFrames` equals the catalog `finalMessage`
    - **Property 21: Final_Message streams verbatim through the full pipeline**
    - **Validates: Requirements 5.9, 13.3**
    - _Requirements: 12.15_

- [x] 7. Implement the Session_Store
  - [x] 7.1 Create session types and cookie constants
    - `lib/session/types.ts`: `SessionStatus`, `Exchange` (with `id`), `Session` (with uncapped `exchangeCount`, `status`, `finalMessage`, `lastActivity`)
    - `lib/session/cookie.ts`: cookie name and options (`httpOnly: true`, `sameSite: "lax"`, `path: "/"`)
    - _Requirements: 7.2, 7.12_

  - [x] 7.2 Create `lib/session/store.ts`
    - `SessionStore` class with `create`, `get`, `recordExchange`, `beginClosing`, `finishClosing`, `remove`, `sweepIdle`
    - `recordExchange` refuses when `status !== "open"`, assigns `id` with `crypto.randomUUID`, appends, increments `exchangeCount` (uncapped), trims to the newest 50, recomputes `veilThickness` with `computeVeilThickness`, and updates `lastActivity`
    - A Session is marked `closing` when recording brings `veilThickness` to 0; the Final_Message is never recorded as an Exchange
    - Lazy 60-minute idle check on access plus one interval timer that is registered lazily on the first `create()` and calls `.unref()`, so importing the module (for example during `next build` prerendering) starts no timer; `globalThis` singleton guarded for development as described in the design; memory only, no file or database writes
    - _Requirements: 2.3, 7.1, 7.3, 7.4, 7.6, 7.7, 7.8, 7.9, 7.12, 13.1, 13.8, 13.13, 13.14_

  - [ ]* 7.3 Write property test for creation invariants
    - File `lib/session/store.create.test.ts`
    - **Property 1: Session creation invariants and id freshness**
    - **Validates: Requirements 2.3, 13.18**

  - [ ]* 7.4 Write property test for unknown ids
    - File `lib/session/store.unknown.test.ts`
    - **Property 3: Unknown or missing Session is treated as invalid**
    - **Validates: Requirements 2.4, 7.3**

  - [ ]* 7.5 Write property test for the record/read round trip, ordering and cap
    - File `lib/session/store.roundtrip.test.ts`, with sequence lengths above and below 50
    - **Property 12: Session_Store record/read round trip, ordering, and 50-cap truncation**
    - **Validates: Requirements 7.4, 7.5, 7.8**
    - _Requirements: 12.3_

  - [ ]* 7.6 Write property test for isolation
    - File `lib/session/store.isolation.test.ts`
    - **Property 13: Exchange isolation across Sessions**
    - **Validates: Requirements 7.6**
    - _Requirements: 12.3_

  - [ ]* 7.7 Write property test for the uncapped count
    - File `lib/session/store.count.test.ts`, including the Veil_Thickness bounds, monotonicity and zero-from-10th checks over sequences longer than 50
    - **Property 14: Exchange count is monotonic and cap-independent**
    - **Validates: Requirements 7.12**
    - _Requirements: 12.7, 12.8_

  - [ ]* 7.8 Write property test for unique ids and the newest Exchange after the cap
    - File `lib/session/store.ids.test.ts`
    - **Property 31: The newest recorded Exchange id is always present after the cap**
    - **Validates: Requirements 7.8, 8.11**

  - [ ]* 7.9 Write unit tests for idle sweep, restart, closing guards, and timer registration
    - File `lib/session/store.lifecycle.test.ts` using fake timers: Session removed at 60 minutes idle and kept just under; a fresh `SessionStore` treats old ids as unknown; `recordExchange` on a `closing` or `closed` Session records nothing; Session reaching 0 becomes `closing`, `finishClosing` makes it `closed`; importing the store module starts no timer until the first `create()`, and the timer is unref'd
    - _Requirements: 7.7, 7.9, 13.1, 13.6, 13.13, 13.14_

- [x] 8. Implement the live-exchange reducer
  - [x] 8.1 Create `lib/stream/live-exchange.ts` (pure, no React imports)
    - `LiveExchange`, `StreamState`, `StreamAction`, `streamReducer`, `visibleLiveExchange` with the semantics stated in the design Data Models section (`open`, `reply-chunk`, `final-chunk`, `done`, `fail`, `reconciled`)
    - _Requirements: 4.5, 4.10, 8.9, 8.10, 8.11, 8.12, 8.13, 8.14_

  - [ ]* 8.2 Write property test for chunk accumulation
    - File `lib/stream/live-exchange.accumulation.test.ts`
    - **Property 6: Chunk accumulation preserves order within a segment**
    - **Validates: Requirements 4.5, 4.10, 8.10, 13.5**

  - [ ]* 8.3 Write property test for exactly-once rendering
    - File `lib/stream/live-exchange.once.test.ts`
    - **Property 16: In_Progress_Exchange resolves to exactly one rendered Exchange**
    - **Validates: Requirements 8.11**
    - _Requirements: 12.14_

  - [ ]* 8.4 Write property test for failure handling
    - File `lib/stream/live-exchange.fail.test.ts`
    - **Property 29: Failure or abort clears an unrecorded live row and leaves the log unchanged**
    - **Validates: Requirements 4.7, 4.8, 4.9, 8.12, 8.14**
    - _Requirements: 12.14_

  - [ ]* 8.5 Write property test for Final_Message separation
    - File `lib/stream/live-exchange.final.test.ts`
    - **Property 30: Final_Message chunks never enter the live exchange**
    - **Validates: Requirements 8.13, 13.5, 13.8**

  - [ ]* 8.6 Write property test for reconciliation
    - File `lib/stream/live-exchange.reconcile.test.ts`
    - **Property 33: Reconciliation is idempotent and ignores unrelated ids**
    - **Validates: Requirements 8.11, 8.12**

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement the Session_Route_Handler
  - [x] 10.1 Create `app/api/session/route.ts`
    - Read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`, `01-app/01-getting-started/15-route-handlers.md` and `.../04-functions/cookies.md` first
    - Export only `POST`; do not export `dynamic` or any other segment config (design section "Cache Components and Suspense Boundaries", subsection 4); `POST` is never cached, and it may read and set cookies directly
    - `POST` with `{ spiritId }` creates a Session and sets the cookie (`HttpOnly`, `SameSite=Lax`); it first removes any Session named by the incoming cookie; it validates `spiritId` by calling the cached `getSpirit(id)` from the handler body (not a `"use cache"` directive in the handler); unknown `spiritId` returns a non-2xx JSON error
    - `POST` with `{ action: "new" }`: unknown Session returns 401, an `open` Session returns 409 (no mutation in both), a `closing` or `closed` Session is removed, the cookie is cleared, and the response is 200 with no new Session
    - This is the only module that sets or clears the Session cookie
    - _Requirements: 2.3, 2.6, 7.2, 7.10, 11.5, 13.15, 13.16, 13.18, 13.19, 13.21, 13.22_

  - [ ]* 10.2 Write property test for new-séance authorization
    - File `app/api/session/route.new-seance.test.ts`
    - **Property 24: New-séance requests are authorized strictly by Session status**
    - **Validates: Requirements 13.16, 13.21, 13.22**
    - _Requirements: 12.12_

  - [ ]* 10.3 Write property test for superseding the cookie Session
    - File `app/api/session/route.supersede.test.ts`
    - **Property 25: Creating a Session always supersedes any Session named by the incoming cookie**
    - **Validates: Requirements 13.19**

  - [ ]* 10.4 Write unit tests for the Session_Route_Handler
    - File `app/api/session/route.cookie.test.ts`: `Set-Cookie` carries `HttpOnly` and `SameSite=Lax` on creation; the cookie is cleared on a successful new séance; the closed Session id becomes unknown; a following creation yields a different id, empty log, veil 100, and the newly chosen Spirit (including a different Spirit); unknown `spiritId` returns an error
    - _Requirements: 2.3, 7.2, 12.9, 12.12, 13.16, 13.18_

- [x] 11. Implement the streaming Route_Handler
  - [x] 11.1 Create `app/api/ask/route.ts`
    - Export only `POST`; do not export `dynamic` or any other segment config; `POST` reads the cookie only (never sets it); validate the Session (401), status (409 for `closing` or `closed`, before any provider call), and the trimmed question (400 above 280 characters or empty)
    - Resolve the bound Spirit with the cached `getSpirit(session.spiritId)`, passing only the plain `spiritId` string (the cookie and store are read outside the cached scope)
    - Return `new Response(stream, { status: 200 })` built from the provider's `AsyncIterable` through `chunkText` and `encodeFrame` (the `iteratorToStream` pattern from the Route Handler docs)
    - Reply segment: stream `reply` chunk frames, check `request.signal.aborted` with no `await` before recording, `recordExchange`, then emit one `done` frame (`exchangeId`, `veilThickness`, `closing`)
    - If recording brings the veil to 0: `beginClosing`, stream the `closing` text as `final` frames, then `finishClosing`; no `done` frame and no Exchange for the final segment
    - Provider failure or abort before recording: error the stream and record nothing; failure or abort during `final`: keep the Exchange and mark the Session `closed`
    - Pass the abort signal through so the provider iteration is cancelled
    - _Requirements: 3.4, 4.1, 4.2, 4.6, 4.7, 4.8, 4.11, 4.13, 5.7, 11.5, 13.3, 13.4, 13.6, 13.7, 13.8, 13.12, 13.13_

  - [x] 11.1a Pace the reply stream in `app/api/ask/route.ts`
    - Add `lib/stream/pacing.ts` exporting the single constant `REVEAL_DELAY_MS = 35` and `pause(signal, ms = REVEAL_DELAY_MS)`, which resolves after `ms` or immediately when `signal` aborts, and resolves at once without a timer when `ms <= 0`
    - In the route, `await pause(request.signal)` between consecutive chunks of the `reply` segment and of the `final` segment (not before the first chunk and not after the last), then re-check `signal.aborted` and throw as before; the abort-then-record check stays free of `await`
    - Tests set the delay to zero by mocking `@/lib/stream/pacing` (`REVEAL_DELAY_MS: 0`) or by calling `pause(signal, 0)`
    - Server side only: no delay is added on the client and task 15.3 is unchanged
    - _Requirements: 4.1, 4.8, 11.5_
  - [ ]* 11.2 Write property test for over-length questions
    - File `app/api/ask/route.length.test.ts`
    - **Property 5: Over-length questions are rejected with 400**
    - **Validates: Requirements 3.4**

  - [ ]* 11.3 Write property test for exact, singular recording
    - File `app/api/ask/route.record.test.ts`
    - **Property 10: Successful reply recording is exact and singular**
    - **Validates: Requirements 4.6, 4.10**

  - [ ]* 11.4 Write property test for failure and abort
    - File `app/api/ask/route.failure.test.ts` with a controllable fake provider
    - **Property 11: Failure or abort before completion records nothing**
    - **Validates: Requirements 4.7, 4.8**

  - [ ]* 11.5 Write property test for `final` frame gating and order
    - File `app/api/ask/route.final-order.test.ts`
    - **Property 19: Final frames appear exactly once, only after the closing Exchange, and only after all reply frames**
    - **Validates: Requirements 4.13, 13.1, 13.3, 13.4**

  - [ ]* 11.6 Write property test for exchange accounting during `final`
    - File `app/api/ask/route.final-accounting.test.ts`, covering success, provider failure, and abort in the `final` segment
    - **Property 20: The Final_Message segment never changes exchange accounting**
    - **Validates: Requirements 9.10, 13.8**
    - _Requirements: 12.16_

  - [ ]* 11.7 Write property test for rejected closed Sessions
    - File `app/api/ask/route.closed.test.ts`
    - **Property 22: Requests against a Closing or Closed Session are rejected without side effects**
    - **Validates: Requirements 13.12, 13.14**
    - _Requirements: 12.11_

  - [ ]* 11.8 Write property test for provider substitution
    - File `app/api/ask/route.provider-swap.test.ts`
    - **Property 26: Swapping SpiritProvider implementations does not change downstream handling**
    - **Validates: Requirements 5.7**

  - [ ]* 11.9 Write property test for the `done` frame
    - File `app/api/ask/route.done.test.ts` using a spy store to check the Exchange exists when the `done` frame is read
    - **Property 32: Done frame follows recording and precedes final frames**
    - **Validates: Requirements 4.6, 4.10, 4.13, 8.11, 13.3**

  - [ ]* 11.10 Write unit tests for Route_Handler status codes and concurrency
    - File `app/api/ask/route.status.test.ts`: 200 plus streamed UTF-8 body, 400, 401 for an unknown Session, 409 for `closing` and `closed`, provider not called on rejection, abort cancels the provider and records nothing, closing Exchange is followed by `final` frames in the same stream and then the Session is `closed`, a second in-flight request records nothing once the Session is `closing`
    - _Requirements: 4.1, 4.2, 4.8, 12.4, 12.11, 13.13_

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Build shared presentational UI
  - [x] 13.1 Add theme and motion styles
    - In `app/globals.css`: haunted palette via theme tokens for dark and light (text contrast at least 4.5:1), a "thin veil" visual state class, and decorative animations (flicker, drift, pulse, planchette) that are disabled inside `@media (prefers-reduced-motion: reduce)`
    - Visible focus ring styles for all interactive controls
    - Add any needed shadcn components with `npx shadcn@latest add <component>` rather than hand-writing them
    - _Requirements: 9.9, 10.1, 10.5, 10.6, 11.3_

  - [x] 13.2 Create `components/seance/veil-meter.tsx`
    - Takes `value` (0 to 100); shows the number and a visual bar; `role="meter"` with `aria-valuemin={0}`, `aria-valuemax={100}`, `aria-valuenow`; applies the thin-veil state when value is at most 30; no transition under reduced motion
    - _Requirements: 9.6, 9.7, 9.9, 10.2_

  - [ ]* 13.3 Write property test for the Veil_Meter
    - File `components/seance/veil-meter.test.tsx`
    - **Property 18: Veil_Meter accessible value matches thickness**
    - **Validates: Requirements 9.7, 9.9**
    - _Requirements: 12.5_

  - [x] 13.4 Create `components/seance/exchange-card.tsx` and `components/seance/spirit-log-list.tsx`
    - `ExchangeCard` shows question, reply, and Spirit name, and is shared by the log list and the live row
    - `SpiritLogList` is a synchronous presentational component that renders recorded Exchanges newest first with `key={exchange.id}`
    - _Requirements: 8.6, 8.7_

  - [ ]* 13.5 Write property test for the Spirit_Log list
    - File `components/seance/spirit-log-list.test.tsx`
    - **Property 15: Spirit_Log renders all Exchanges with required fields, newest first, with In_Progress_Exchange on top**
    - **Validates: Requirements 8.6, 8.7, 8.9**
    - _Requirements: 12.5_

- [x] 14. Build the Veil_Screen
  - [x] 14.1 Create `components/veil-screen/spirit-picker.tsx` and update `app/page.tsx`
    - `app/page.tsx` becomes an async Server Component that awaits the cached `getSpirits()` from `lib/spirits/cached-catalog.ts` and passes the Spirits as props to the picker; it reads no cookie, so the whole page is in the static shell; replace the template placeholder; no segment config exports
    - Client picker: `role="radiogroup"` of keyboard-operable cards showing name, era, and personality; on selection `POST /api/session` with `{ spiritId }`, then `router.push("/seance")`; on failure show an error and keep all three Spirits selectable
    - Run `npm run build` and confirm `/` is prerendered and its HTML contains the name, era and personality of all three Spirits
    - _Requirements: 2.2, 2.3, 2.5, 2.6, 10.6, 11.1, 11.2, 11.5_

  - [ ]* 14.2 Write component tests for the Veil_Screen
    - File `components/veil-screen/spirit-picker.test.tsx`: three Spirits with name, era, and personality; keyboard selection with Tab, Enter, and Space; selection posts the Spirit id and navigates to `/seance`; failure shows an error and the Spirits stay selectable; selecting a different Spirit after a new séance posts the new id
    - _Requirements: 2.2, 2.5, 2.6, 12.5, 12.12_

- [ ] 15. Build the Seance_Screen
  - [x] 15.1 Create `components/seance/seance-client.tsx` and the stream context
    - Client Component that owns `useReducer(streamReducer)`, the `AbortController`, the fetch stream reader loop (decode with `decodeFrames`), reduced-motion detection with `matchMedia`, and `useTransition` around `router.refresh()`; exposes state, session status, veil thickness, and the reduced-motion flag through `SeanceStreamContext`
    - Dispatch `open` on a 200 response, `reply-chunk` and `final-chunk` by segment, `done` on the `done` frame (update veil thickness from the frame), and `fail` on error, abort, or a stream that ends without `done`
    - Refresh after `done`; defer the refresh until the `final` segment ends when `closing` is true; retry up to two more times if the id is missing, then show the notice "The log could not be refreshed"; on 401 redirect to `/`
    - Tie `abort()`, the `matchMedia` listener and retry timers to effect cleanup (not only unmount), and also abort on `pagehide`, because with Cache Components a navigated-away route is hidden by `<Activity>` rather than unmounted (design section "Navigation, Activity and client state")
    - Accepts the Suspense-wrapped log as `children`
    - _Requirements: 3.5, 3.6, 4.5, 4.8, 4.9, 4.10, 4.11, 8.5, 8.9, 8.10, 8.11, 8.12, 8.14, 9.8, 13.5, 13.7_

  - [x] 15.2 Create `components/seance/seance-state-boundary.tsx`
    - Client Component that reads `useRouter().bfcacheId` (read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-router.md` and `01-app/02-guides/preserving-ui-state.md` first) and renders `<Fragment key={bfcacheId}>` around its children (`SeanceClient`)
    - A push navigation to `/seance` then starts with a fresh reducer, while back/forward and `router.refresh()` keep the live row
    - _Requirements: 8.11, 13.17, 13.18, 11.5_

  - [x] 15.3 Create `components/seance/board.tsx`
    - Ouija-style surface; the only `aria-live="polite"` region; renders `state.live.reply` and `state.finalText`; planchette animation keyed to chunk arrival, disabled under reduced motion, with no added per-character delay
    - Show the in-character error message when the stream fails
    - _Requirements: 3.1, 4.5, 4.9, 10.2, 10.3, 10.4_

  - [ ] 15.4 Create `components/seance/question-form.tsx`
    - Text input and submit control; trim the value; empty after trim shows a validation message and sends nothing; submit disabled while streaming and while the Session is `closing` or `closed`; input cleared and submit re-enabled when the reply completes
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 3.6, 13.9_

  - [ ] 15.5 Create the live log row, log shell, Spirit_Log Server Component, and fallback
    - `live-exchange-row.tsx`: stateless; renders the In_Progress_Exchange through `ExchangeCard`; `aria-busy="true"` while streaming, no live-region attribute
    - `spirit-log-shell.tsx` (Client): renders the live row above `children`, hides it when `visibleLiveExchange(state, recordedIds)` is null, dispatches `reconciled(recordedIds)` in a layout effect, shows the in-character empty state only when `recordedCount === 0` and no live row is visible
    - `spirit-log.tsx` (async Server Component): calls `await cookies()` first (read only, never `.set` or `.delete`), then reads Exchanges from the store newest first, renders `SpiritLogShell` around `SpiritLogList`; it is always rendered inside its own `<Suspense>` boundary, and no segment config is exported
    - `apparition-fallback.tsx`: static ghostly placeholder with an accessible label stating the log is materialising, and also renders the live row above the placeholder
    - _Requirements: 8.1, 8.3, 8.4, 8.8, 8.9, 8.10, 8.11, 8.13, 7.10, 10.1, 11.5_

  - [x] 15.6 Create `components/seance/new-seance-button.tsx`
    - Shown when the Session is `closing` or `closed` and the Final_Message is fully displayed; labelled "Begin a new séance"; posts `{ action: "new" }` to `/api/session`, then navigates to `/`; on failure shows an error, stays enabled, and leaves the closed state unchanged
    - _Requirements: 13.10, 13.15, 13.17, 13.20_

  - [ ] 15.7 Create `components/seance/seance-session.tsx`, `components/seance/seance-skeleton.tsx`, and a pure initial-state builder
    - `seance-session.tsx`: async Server Component that calls `await cookies()` first (read only), then the Session_Store; `redirect("/")` for a missing or unknown Session (a client-side redirect because it runs after streaming starts); resolves the Spirit with the cached `getSpirit`; renders `SeanceStateBoundary` > `SeanceClient` containing `Board`, `QuestionForm`, `VeilMeter`, `NewSeanceButton`, and `<section aria-label="Spirit log">` with `<Suspense fallback={<ApparitionFallback />}><SpiritLog /></Suspense>`
    - `seance-skeleton.tsx`: static fallback for the outer boundary with no Session-dependent data: disabled, `aria-busy` placeholders for the Board and question form, an inert `aria-hidden` Veil_Meter placeholder with no `meter` role and no value, and `ApparitionFallback` for the log area
    - `lib/session/initial-state.ts`: pure function that turns a Session into the props for `SeanceClient`: Spirit, status, `veilThickness`, and for `closing` or `closed` the full `finalMessage` and the recorded Exchanges
    - On reload of a closing or closed Session show the complete Final_Message without streaming, the Exchanges, a veil of 0, and the New_Seance_Button
    - _Requirements: 2.4, 8.2, 9.8, 13.9, 13.11, 11.1, 11.2, 11.5_

  - [ ] 15.8 Create `app/seance/page.tsx`
    - Synchronous Server Component (not `async`) that renders the static frame (title, link back, layout containers, background) and `<Suspense fallback={<SeanceSkeleton />}><SeanceSession /></Suspense>`; it reads no cookie itself; static `metadata` only
    - Do not export `dynamic` or any other segment config (design section "Cache Components and Suspense Boundaries", subsection 4)
    - Run `npm run build` and confirm that `/seance` builds with no blocking route error and that its static shell contains no Session-dependent text
    - _Requirements: 2.4, 8.2, 8.3, 11.1, 11.2, 11.5_

  - [ ]* 15.9 Write property test for question submission
    - File `components/seance/question-form.test.tsx`
    - **Property 4: Valid submission forwards exactly the trimmed question**
    - **Validates: Requirements 3.2, 3.3**

  - [ ]* 15.10 Write property test for closed-session reload state
    - File `lib/session/initial-state.test.ts`, plus an example test that the rendered closed-session UI shows the full Final_Message, Exchanges, veil 0, and the New_Seance_Button without a stream
    - **Property 23: Closed-session reload exposes complete, non-streamed state**
    - **Validates: Requirements 13.11**
    - _Requirements: 12.17_

  - [ ]* 15.11 Write component tests for the stream flows
    - Files `components/seance/seance-client.test.tsx`, `board.test.tsx`, `new-seance-button.test.tsx` with a fake fetch stream and mocked `next/navigation`: submit disabled while streaming then re-enabled and cleared; chunks appended in order; in-character error and re-enabled submit on stream error; Board shows the Final_Message character by character from `final` frames; input and submit disabled in `closing` and `closed`; New_Seance_Button appears after the Final_Message is fully displayed, navigates to `/` on success, shows an error and stays enabled on failure; `router.refresh` runs inside a transition after `done`, and is deferred until the `final` segment ends for a closing Exchange; error or abort during `final` keeps the recorded Exchange once and shows the full stored Final_Message
    - _Requirements: 3.5, 3.6, 4.9, 8.5, 9.8, 12.13, 13.5, 13.7, 13.9, 13.10, 13.15, 13.17, 13.20_

  - [ ]* 15.12 Write component tests for the live row, shell, and fallback
    - Files `components/seance/spirit-log-shell.test.tsx`, `live-exchange-row.test.tsx`, `apparition-fallback.test.tsx`: live row above recorded Exchanges, updates per chunk, replaced exactly once when `recordedIds` includes its id (including the 50-cap case), removed on error or abort, empty state never shown while a live row is visible, fallback has the accessible "materialising" label and renders the live row, no Final_Message ever rendered as an Exchange
    - _Requirements: 8.3, 8.4, 8.8, 8.9, 8.10, 8.11, 8.12, 8.13, 8.14, 12.5, 12.14_

  - [ ]* 15.13 Write the reduced-motion and accessibility tests
    - File `components/seance/motion.test.tsx`: under `prefers-reduced-motion: reduce` decorative animation classes and planchette animation are absent and the Veil_Meter has no transition class, for both `reply` and `final` chunks; only the Board region has `aria-live="polite"`; the live row has `aria-busy` while streaming; controls are keyboard reachable
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 12.6_

  - [ ]* 15.14 Write the cookie-usage scan test
    - File `app/cookie-usage.test.ts`: a static source scan asserting that only `app/api/session/route.ts` calls `.set` or `.delete` on the cookie store, and that no `page.tsx`, layout, or file under `components/` does
    - _Requirements: 7.10, 12.10_

  - [ ]* 15.15 Write the Suspense composition and server-read order scan test
    - File `app/seance/composition.test.tsx` (`// @vitest-environment node`): `app/seance/page.tsx` is synchronous; calling its default export returns a tree in which `SeanceSession` is a descendant of a `Suspense` element whose `fallback` is `SeanceSkeleton`; the source of `seance-session.tsx` places `SpiritLog` inside a `Suspense` element whose `fallback` is `ApparitionFallback`; the sources of `SeanceSession` and `SpiritLog` call `cookies()` before any store method; `app/layout.tsx` and `app/page.tsx` contain no `cookies()` or Session_Store read
    - _Requirements: 8.2, 8.3, 11.1, 11.5_

  - [ ]* 15.16 Write the transition and bfcacheId tests
    - Files `components/seance/seance-client.transition.test.tsx` and `components/seance/seance-state-boundary.test.tsx` with `useRouter` mocked: while `router.refresh` suspends a boundary inside a transition, neither `SeanceSkeleton` nor `ApparitionFallback` is rendered again once content was revealed; changing `bfcacheId` resets the `SeanceClient` reducer state; re-rendering with the same `bfcacheId` (as `router.refresh()` does) keeps the live row; the reader effect cleanup calls `abort()`
    - _Requirements: 8.5, 8.11, 4.8, 13.17_

- [ ] 16. Final checkpoint - Ensure all tests pass
  - Run `npm run test`, `npm run typecheck`, `npm run lint`, `npm run format`, and `npm run build`, fix any failures, and ask the user if questions arise.
  - `npm run build` must succeed with no blocking route error; the route table shows `/` as prerendered and `/seance` with a static shell
  - Manual check for the user: run `npm run dev` yourself, pick a Spirit, ask questions, and confirm streaming, the log, the veil meter and the new séance flow
  - _Requirements: 11.3, 11.4, 11.5_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Requirement 12 describes the full Test_Suite; skipping optional tests skips that coverage.
- Each task references specific requirements for traceability. Some requirement numbers are duplicated inside Requirements 5 and 9 of the requirements document; references use the number as written.
- Property tests validate universal correctness properties from the design (Properties 1 to 33); unit and component tests validate examples and edge cases.
- Every property test uses fast-check with the global `numRuns: 100` configured in task 1.1 and a comment tag `Feature: seance-haunted-app, Property N: <text>`.
- Cache Components tasks follow the design section "Cache Components and Suspense Boundaries": task 2 (configuration), task 3.2 (cached catalog), tasks 14.1, 15.5, 15.7 and 15.8 (Suspense boundaries and static shell), task 15.2 (`bfcacheId`), and the build checks in tasks 2.1, 3.2, 14.1, 15.8 and 16.
- Non-test deployment constraint: the app assumes a single long-lived Node.js host; no database, no LLM client, no credentials.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "2.3", "3.1", "5.1", "5.4", "7.1", "8.1"] },
    {
      "id": 4,
      "tasks": ["3.2", "3.3", "4.1", "5.2", "5.3", "5.5", "8.2", "8.3", "8.4", "8.5", "8.6"]
    },
    { "id": 5, "tasks": ["3.4", "4.2", "4.3", "4.4", "6.1", "7.2"] },
    {
      "id": 6,
      "tasks": ["6.2", "6.3", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9"]
    },
    { "id": 7, "tasks": ["9"] },
    { "id": 8, "tasks": ["10.1", "11.1"] },
    {
      "id": 9,
      "tasks": ["10.2", "10.3", "10.4", "11.1a", "11.2", "11.3", "11.4", "11.5", "11.6", "11.7", "11.8", "11.9", "11.10"]
    },
    { "id": 10, "tasks": ["12"] },
    { "id": 11, "tasks": ["13.1", "13.2", "13.4", "14.1", "15.1", "15.2", "15.6"] },
    { "id": 12, "tasks": ["13.3", "13.5", "14.2", "15.3", "15.4", "15.5"] },
    { "id": 13, "tasks": ["15.7", "15.9", "15.11", "15.12"] },
    { "id": 14, "tasks": ["15.8", "15.10", "15.13", "15.14"] },
    { "id": 15, "tasks": ["15.15", "15.16"] },
    { "id": 16, "tasks": ["16"] }
  ]
}
```
