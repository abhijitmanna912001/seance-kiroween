# Design Document

## Overview

Séance is a Next.js 16 (App Router) app that renders a Halloween séance experience. A visitor lands on the **Veil_Screen**, chooses one of three **Spirits**, and is moved to the **Seance_Screen**, where they ask questions on a ouija-style **Board**. Replies stream in character by character from a pluggable **SpiritProvider**, the **Spirit_Log** (an async Server Component) lists past exchanges, and the **Veil_Meter** shows how thin the veil has become. After 10 exchanges the veil reaches 0, the Spirit streams a **Final_Message** in the same response, and the visitor can start a new séance.

This design targets:

- Next.js 16.4.6, App Router, React 19 Server Components by default.
- An in-memory `Session_Store` living in server (Node.js process) memory, valid because the app assumes a single long-lived server host (no serverless, no multi-instance).
- A clean `SpiritProvider` interface so a future LLM-backed provider can be swapped in without touching Route Handlers, the Board, or the Spirit_Log.
- Deterministic, network-free default behavior (`ScriptedSpiritProvider`) so tests are repeatable.
- Cache Components (`cacheComponents: true`). The Spirit_Catalog is cached with `"use cache"` and is part of the static shell. Every read of the Session cookie or the Session_Store sits inside a `<Suspense>` boundary and streams at request time. See "Cache Components and Suspense Boundaries".

### Research summary (Next.js 16 docs, read from `node_modules/next/dist/docs/`)

- **Route Handlers** (`01-app/01-getting-started/15-route-handlers.md`, `01-app/03-api-reference/03-file-conventions/route.md`): Route Handlers live in `route.ts` files under `app/`, use the Web `Request`/`Response` APIs, and are not cached by default for non-GET methods. A `ReadableStream` can be returned directly as a `Response` body; the docs show the standard "convert async iterator to stream" pattern (`iteratorToStream`) which this design reuses for turning a `SpiritProvider`'s `AsyncIterable<string>` into a `ReadableStream<Uint8Array>`.
- **Cookies** (`01-app/03-api-reference/04-functions/cookies.md`): `cookies()` is async. Reading works in Server Components (the browser already sent the cookie). **Setting or deleting a cookie is only supported in a Server Function or a Route Handler**, never during Server Component rendering, because HTTP forbids `Set-Cookie` after the response has started streaming. This directly confirms the requirement that only `Session_Route_Handler` (a Route Handler) may call `.set`/`.delete` on the cookie store, and Server Components (the Spirit_Log, the Seance_Screen server shell) may only `.get` it. With Cache Components enabled, `cookies()` no longer opts the whole route into dynamic rendering. Called inside a `<Suspense>` boundary it streams only that subtree at request time and the rest of the route is prerendered. Called outside a boundary it prevents the route from being prerendered (`01-app/03-api-reference/04-functions/cookies.md`, "Good to know"). This app wants exactly that split: Session-dependent output is never in the shared static shell.
- **Streaming** (`01-app/02-guides/streaming.md`): Each `<Suspense>` boundary is an independent streaming point; React streams completed HTML for a boundary as soon as the async Server Component inside it resolves. This backs the Spirit_Log's own Suspense boundary and its `Apparition_Fallback`.
- **Server/Client Components** (`01-app/01-getting-started/05-server-and-client-components.md` and steering `structure.md`): default to Server Components; add `"use client"` only where state, effects, or browser APIs (fetch with streaming reader, DOM focus, `matchMedia` for reduced motion) are required. The Board, the question form, and the streaming consumer must be Client Components; the Spirit_Log, Veil_Screen shell, and layout stay Server Components.
- **Testing** (`01-app/02-guides/testing/vitest.md`): Vitest does not support `async` Server Components. The Spirit_Log is necessarily an async Server Component (it awaits the Session_Store). Per the docs' own guidance, its *data-returning logic* (reading Exchanges for a Session) is unit-tested directly against the Session_Store/Spirit_Engine (plain async functions, no React rendering involved), while the *rendering* of a list of Exchanges is extracted into a small synchronous presentational Client/Server-safe component (`SpiritLogList`) that Vitest + Testing Library can render directly with example Exchanges. This avoids trying to render an async Server Component in Vitest at all.
- **Cache Components** (`01-app/03-api-reference/05-config/01-next-config-js/cacheComponents.md`, `01-app/01-getting-started/08-caching.md`): `cacheComponents` is enabled for this app (the steering file `.kiro/steering/seance-conventions.md` already states it; the repo's `next.config.ts` is still empty and must be updated, see "Cache Components and Suspense Boundaries"). Data fetching is dynamic by default. Next.js prerenders a static shell and streams dynamic content into `<Suspense>` fallbacks. This supersedes the earlier assumption that no flag was set and that `export const dynamic = "force-dynamic"` was needed: `01-app/02-guides/migrating-to-cache-components.md` ("`dynamic = "force-dynamic"`") says to remove that config, because uncached data and Request-time APIs already run at request time. The design therefore exports no `dynamic`, `revalidate`, `fetchCache` or `runtime` segment config anywhere.
- **`"use cache"`** (`01-app/03-api-reference/01-directives/use-cache.md`, `01-app/03-api-reference/04-functions/cacheLife.md`): cached functions must be async, arguments and return values must be serializable, and cached scopes cannot call `cookies()`, `headers()` or `searchParams`, including through helpers (`next-request-in-use-cache` error). Request values are read outside the cached scope and passed in as arguments. On a dynamically rendered route that error can pass `next build` and fail under `next start`.
- **Predictable vs per-request data** (`01-app/01-getting-started/08-caching.md`, "Predictable values" and "Random values and timestamps"): synchronous reads, including from in-memory sources, are treated as predictable and are prerendered into the static shell; the docs say to call `connection()` first for per-request data from a synchronous source. `Math.random()`, `Date.now()` and `crypto.randomUUID()` in a Server Component trigger the blocking-prerender insights unless deferred to request time. The Session_Store is exactly such a source, so every read of it must follow an `await cookies()` in the same Suspense-wrapped component.
- **Route Handlers with Cache Components** (`01-app/01-getting-started/15-route-handlers.md`, "With Cache Components"): only `GET` handlers follow the prerendering model; other methods are not cached. `use cache` cannot be used directly in a handler body and must be extracted to a helper. Both handlers in this app are `POST`, so the Suspense rule does not apply to them.
- **Activity** (`01-app/03-api-reference/05-config/01-next-config-js/cacheComponents.md`, "Navigation with Activity"; `01-app/02-guides/preserving-ui-state.md`): with Cache Components, client navigation hides the previous route with `<Activity mode="hidden">` instead of unmounting it. State is preserved, effects are cleaned up on hide and recreated on show, and up to 3 routes are kept. This affects `SeanceClient` (see "Navigation, Activity and client state").
- **In-memory store across Route Handlers and Server Components in the same process** (confirmed against the self-hosting guide's discussion of per-instance in-memory caches, `01-app/02-guides/self-hosting.md`): a plain module-level `Map` is shared by reference between a Route Handler and a Server Component only if both import the *same module instance*. In `next dev`, Fast Refresh / HMR can re-evaluate a module and reset its top-level state. The standard fix (the same pattern Next.js itself documents for Prisma-client-style singletons) is to stash the store on `globalThis` behind a dev-only guard, so the store instance survives module re-evaluation in development while staying a plain module-local singleton in production:

  ```ts
  // lib/session-store.ts
  const globalForSessions = globalThis as unknown as {
    __seanceSessionStore?: SessionStore
  }
  export const sessionStore =
    globalForSessions.__seanceSessionStore ?? new SessionStore()
  if (process.env.NODE_ENV !== "production") {
    globalForSessions.__seanceSessionStore = sessionStore
  }
  ```

  This guarantees Requirement 7's "single process memory" assumption holds in both `next dev` and `next start`.

## Architecture

```mermaid
graph TD
    subgraph Browser
        VS[Veil_Screen client bits]
        SS[Seance_Screen]
        Board[Board - client]
        Client["SeanceClient - owns stream reader + streamReducer state"]
        Live["Live_Exchange_Row - client, top of log"]
        Log[Spirit_Log - server, Suspense]
        Shell["Spirit_Log_Shell - client, receives recordedIds from server"]
        Meter[Veil_Meter]
    end

    subgraph "Server (single Node process)"
        SRH["Session_Route_Handler app/api/session/route.ts"]
        RH["Route_Handler app/api/ask/route.ts"]
        Engine[Spirit_Engine]
        Chunker[Stream_Chunker]
        Provider[SpiritProvider]
        Scripted[ScriptedSpiritProvider]
        Catalog[Spirit_Catalog]
        Store[(Session_Store - in-memory Map, globalThis singleton)]
    end

    VS -- "POST create session" --> SRH
    SRH -- create/remove Session --> Store
    SRH -- Set-Cookie / clear cookie --> VS
    SS -- "POST question, Session cookie" --> RH
    RH --> Engine
    Engine --> Catalog
    RH --> Provider
    Provider -.default.-> Scripted
    RH --> Chunker
    Chunker -- Stream_Frames --> Board
    RH -- record Exchange / close Session --> Store
    Log -- read Session cookie, read Exchanges --> Store
    Log -- "list + recordedIds" --> Shell
    Client -- "stream state via context" --> Board
    Client -- "stream state via context" --> Shell
    Shell --> Live
    Client -- "startTransition(router.refresh)" --> Log
    Meter -- Veil_Thickness --> Engine
```

### Module layout (per steering conventions)

```
app/
  page.tsx                      Veil_Screen (async Server Component, fully static: awaits cached getSpirits())
  seance/
    page.tsx                    Seance_Screen (sync Server Component: static frame + <Suspense> around SeanceSession)
  api/
    session/route.ts            Session_Route_Handler (POST create, POST new-seance). No segment config exports
    ask/route.ts                 Route_Handler (POST question -> streamed Stream_Frames). No segment config exports
components/
  veil-screen/
    spirit-picker.tsx           Client Component: keyboard-selectable Spirit cards
  seance/
    board.tsx                   Client Component: renders streaming reply/final text, aria-live
    question-form.tsx           Client Component: input + submit, disabled states
    veil-meter.tsx              Server Component (receives value as prop) + client variant for live updates
    seance-session.tsx          Server Component, async: reads cookie + Session_Store, redirects, renders SeanceClient (always rendered inside a Suspense boundary)
    seance-skeleton.tsx         Static fallback for the outer boundary (contains ApparitionFallback)
    seance-state-boundary.tsx   Client Component: keys the SeanceClient subtree by useRouter().bfcacheId
    spirit-log.tsx              Server Component, async, reads cookie + Session_Store, always rendered inside its own Suspense boundary
    spirit-log-list.tsx         Presentational component (sync), renders Exchange[] - unit-testable
    spirit-log-shell.tsx        Client Component: renders live row above the server-rendered list, empty state, dedupe by id
    live-exchange-row.tsx       Client Component: the In_Progress_Exchange row (uses shared ExchangeCard)
    exchange-card.tsx           Presentational component shared by SpiritLogList and Live_Exchange_Row
    apparition-fallback.tsx     Loading fallback for Suspense (also renders Live_Exchange_Row, see Live Exchange section)
    new-seance-button.tsx       Client Component
    seance-client.tsx           Client Component orchestrator: fetch stream, in-progress exchange state, reduced motion
lib/
  spirits/
    catalog.ts                  Spirit_Catalog data and types (3 Spirits, scripts, Final_Message). Plain module, no Next imports
    cached-catalog.ts           getSpirits() and getSpirit(id) with "use cache" + cacheLife("max"); the only module server code uses to read the catalog
    engine.ts                   Spirit_Engine (reply selection, Veil_Thickness)
  provider/
    types.ts                    SpiritProvider interface
    scripted-provider.ts        ScriptedSpiritProvider
  stream/
    chunker.ts                  Stream_Chunker
    frames.ts                   Stream_Frame encode/decode (chunk frames + done control frame)
    pacing.ts                   REVEAL_DELAY_MS (35) and pause(signal, ms): abortable delay between chunks
    live-exchange.ts            Pure streamReducer + visibleLiveExchange selector (no React)
  session/
    types.ts                    Session, Exchange types
    store.ts                    Session_Store (globalThis singleton, TTL sweep)
    cookie.ts                   Session cookie name/options constants
```

### Request flows

**Create Session (Requirement 2, 13.18–13.19)**

1. Client posts `{ spiritId }` to `POST /api/session`.
2. `Session_Route_Handler` reads the incoming Session cookie (if any) via `cookies()`; if it names an existing Session, that Session is removed from the `Session_Store` first (13.19).
3. Handler validates `spiritId` against `Spirit_Catalog` (through the cached `getSpirit(id)`, called from the handler body as a helper because `use cache` cannot be placed in the handler itself, `01-app/01-getting-started/15-route-handlers.md`), creates a Session (`Session_Id` fresh, `exchanges: []`, `exchangeCount: 0`, `veilThickness: 100`, `status: "open"`), stores it, and sets the cookie with `httpOnly`, `sameSite: "lax"`.
4. Responds 200; client navigates to `/seance`.
5. On validation or store failure, responds with a non-2xx JSON error; Veil_Screen shows an error and keeps all Spirits selectable (2.6).

**Ask a question (Requirement 3, 4, 6, 9, 13)**

1. Client (Board/question-form) posts `{ question }` to `POST /api/ask` with the Session cookie attached automatically by the browser.
2. `Route_Handler` reads the Session cookie, looks up the Session in `Session_Store`.
   - No/unknown Session → 401 JSON error, no provider call.
   - Session is `closing` or `closed` → 409 JSON error, no provider call, no Exchange recorded (13.12).
   - Question invalid (empty after trim, or > 280 chars after trim) → 400 JSON error.
3. On success, the handler builds a single `ReadableStream<Uint8Array>` and returns `new Response(stream, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } })` immediately (per the Route Handler streaming pattern from the docs).
4. Inside the stream's executor (an async generator driving `iteratorToStream`):
   a. Resolve the bound Spirit with the cached `getSpirit(session.spiritId)`; the cookie and Session_Store were read in the handler, outside the cached scope, and only the plain `spiritId` string is passed in. Then call `Spirit_Engine.selectReply(spirit, question)` to get reply text (pure, no I/O).
   b. Call `SpiritProvider.reply(spirit, question, sessionContext)`, which for `ScriptedSpiritProvider` yields the already-selected text as a single async value (see Components section) — the provider boundary exists so a future provider can yield real network chunks.
   c. Pipe the provider's output through `Stream_Chunker` (one Unicode code point per chunk) and `Stream_Frame` encoding with segment `"reply"`, enqueueing each frame.
   c2. Pacing: between consecutive chunks (not before the first, not after the last) the generator awaits `pause(signal)` from `lib/stream/pacing.ts`, then re-checks `signal.aborted`. The delay is the single constant `REVEAL_DELAY_MS` (35 ms). `pause` resolves immediately when the signal aborts, and at once without a timer when the delay is 0, so tests mock the module with `REVEAL_DELAY_MS: 0`. The same pacing applies to `final` chunks. The client adds no delay; it renders chunks as they arrive.
   d. On normal completion of the reply segment: check `signal.aborted` and, with no `await` between the check and the call, record the Exchange in `Session_Store` (this assigns the Exchange `id`, advances `exchangeCount` and recomputes `Veil_Thickness` via `Spirit_Engine`). The Exchange is recorded **before** the `done` frame is enqueued.
   d2. Enqueue one `done` control frame `{"type":"done","segment":"reply","exchangeId":"<id>","veilThickness":<n>,"closing":<bool>}`. It is the last frame of the reply segment and tells the client that the recorded Exchange exists and what its id is (see "In-Progress Exchange and the Live Spirit_Log Row").
   e. If recording this Exchange brings `Veil_Thickness` to 0: mark the Session `closing` (the `done` frame carries `closing: true`), obtain the Final_Message via `SpiritProvider.closing(spirit, sessionContext)`, chunk and frame it with segment `"final"`, and enqueue those frames in the same stream, after the `done` frame and all `"reply"` frames (13.3, 4.13). On completion of this segment, mark the Session `closed`. No `done` frame is sent for the `final` segment because the Final_Message is not an Exchange (13.8).
   f. Close the stream.
5. Cancellation: the Route Handler passes the request's `AbortSignal` (`request.signal`) through to the async generator; when the client aborts, the generator's `finally` block stops pulling from the provider and skips recording an Exchange for an incomplete reply segment (4.8), or, if abort happens during the `final` segment, keeps the already-recorded Exchange and still marks the Session `closed` (13.7). An abort that arrives after step d has recorded the Exchange does not undo the recording; the reply segment counts as complete once it is recorded (see "Requirement gaps and interpretations").
6. Errors from the provider during either segment: the generator calls `controller.error(...)` (reply segment, 4.7) or stops emitting further `final` frames and marks the Session `closed` without emitting an error on the already-successful reply segment (13.7) — the error boundary is per-segment, detailed in Error Handling.

**New séance (Requirement 13.15–13.22)**

1. Client posts to `POST /api/session` with an action discriminator (e.g. `{ action: "new" }`) and the existing (closed/closing) Session cookie.
2. `Session_Route_Handler`:
   - Unknown Session_Id → 401 JSON error, no mutation (13.21).
   - Known Session but not `closing`/`closed` → 409 JSON error, no mutation (13.22).
   - Known `closing`/`closed` Session → remove it from `Session_Store`, clear the cookie, respond 200 (13.16).
3. Client navigates to the Veil_Screen; a subsequent Spirit selection follows the "Create Session" flow above, which also independently removes any existing Session named by the cookie (13.19), covering the case where the visitor skips step 2's handler and goes straight to picking a new Spirit.

## Cache Components and Suspense Boundaries

This section applies Requirement 11.5 (use Next.js 16 APIs as documented in `node_modules/next/dist/docs/`) and supports Requirements 2.2, 2.4, 8.1–8.4 and 9.8. Every statement cites the doc it comes from.

### 1. Configuration (`next.config.ts`)

```ts
import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
}

export default nextConfig
```

- `cacheComponents: true` enables `use cache`, `cacheLife`, `cacheTag` and makes Partial Prerendering the default (`01-app/03-api-reference/05-config/01-next-config-js/cacheComponents.md`, "Usage").
- `partialPrefetching` is set explicitly. The docs say that leaving it unset logs a warning, and that `false` is only for migrating an app that adopted Cache Components before Partial Prefetching (same file; `01-app/01-getting-started/08-caching.md`, "Enabling Cache Components"). This is a new app, so it is `true`.
- Cache Components requires the Node.js runtime and does not support the `runtime` route segment config. No file under `app/` exports `runtime`, not even `"nodejs"` (same `cacheComponents.md`, "Good to know"; `01-app/02-guides/migrating-to-cache-components.md`, "`runtime = 'edge'`"). The other segment configs that the migration guide replaces (`dynamic`, `revalidate`, `fetchCache`, `experimental_ppr`) are not exported either.
- The repo's `next.config.ts` currently exports an empty config, so this change is an implementation task. The existing steering file already states that the flag is on.

### 2. Spirit_Catalog is cached with `"use cache"`

The directive lives in `lib/spirits/cached-catalog.ts`, on two named async functions (function-level, not file-level, so no other export is forced to be cached):

```ts
// lib/spirits/cached-catalog.ts
import { cacheLife } from "next/cache"
import { SPIRITS, type Spirit } from "./catalog"

export async function getSpirits(): Promise<readonly Spirit[]> {
  "use cache"
  cacheLife("max")
  return SPIRITS
}

export async function getSpirit(spiritId: string): Promise<Spirit | undefined> {
  "use cache"
  cacheLife("max")
  return SPIRITS.find((s) => s.id === spiritId)
}
```

- **Async and serializable.** Cached functions must be async. Arguments and return values must be serializable: strings, arrays and plain objects are supported, class instances and functions are not (`01-app/03-api-reference/01-directives/use-cache.md`, "Serialization"). `getSpirits()` takes no arguments, `getSpirit` takes one `string`. `Spirit` and `ReplyTemplate` hold only strings, string arrays and plain objects. The keyword `RegExp` map stays in `lib/spirits/engine.ts` and is never returned from a cached function.
- **No request or per-request data.** The functions read no `cookies()`, `headers()`, Session_Store, time or randomness. Cached scopes cannot access Request-time APIs, even through helpers (`use-cache.md`, "Constraints"). The cache key is built from the build ID, function ID and arguments (`use-cache.md`, "Cache keys"), so a catalog change ships with a new build and cannot be stale.
- **`cacheLife("max")`.** The docs recommend pairing every directive with `cacheLife`, otherwise the implicit `default` profile applies (`01-app/01-getting-started/08-caching.md`, "Usage"). The catalog is fixed source data, so it uses the `max` preset (stale 5 minutes, revalidate 30 days, expire 1 year; `cacheLife.md`, preset table). None of the exclusion thresholds applies (revalidate of 0, expire under 5 minutes, stale under 30 seconds; `cacheLife.md`, "Prerendering behavior"), so the result is included in prerenders and in the App Shell. A profile such as `seconds` would turn the catalog into a request-time hole and must not be used.
- **Static shell.** Because the function is cached and has no runtime inputs, its output joins the Veil_Screen's static shell (`use-cache.md`, "Cache output"). `app/page.tsx` is an async Server Component that awaits `getSpirits()` and passes the Spirits as props to the `SpiritPicker` Client Component. Requirement 2.2 (name, era and personality shown on load) is therefore met by prerendered HTML.
- **Module split.** `catalog.ts` stays a plain data and types module with no Next.js imports. Engine, provider and property tests (Properties 2, 21, 27, 28) import it directly, so they never call `cacheLife` outside a Next.js runtime. Server code (pages, Route Handlers) uses `cached-catalog.ts` only.
- **Not cached.** Sessions, Exchanges, Veil_Thickness and Final_Message progress are never inside a cached scope. The Session_Store is also never closed over by a cached function, because captured variables become part of the cache key (`use-cache.md`, "Cache keys").
- **Runtime behavior.** The default cache handler is in-memory. On a self-hosted single process, entries persist across requests (`use-cache.md`, "Runtime caching considerations"), which matches the single-host assumption in Requirement 7. Correctness does not depend on a runtime hit, because the value is also computed during prerendering.

### 3. Where every cookie and Session_Store read sits

Rules:

1. Any component that calls `await cookies()` or reads the Session_Store is rendered inside a `<Suspense>` boundary. With Cache Components, calling `cookies()` inside a boundary streams only that subtree, and calling it outside a boundary prevents prerendering (`cookies.md`, "Good to know"; `08-caching.md`, "Working with runtime APIs"). The prerenderer walks up the tree to the nearest boundary and the build fails with a blocking route error if none exists (`01-app/02-guides/streaming.md`, "When to use `loading.js` vs `<Suspense>`").
2. Boundaries sit as close to the read as the UI allows, rather than in a layout or a `loading.js` high in the tree (`streaming.md`, same section).
3. The cookie read happens before the Session_Store read in the same component. The Session_Store is an in-memory, synchronous source, which the docs classify as predictable and prerenderable unless `connection()` or a Request-time API is awaited first (`08-caching.md`, "Predictable values"). `await cookies()` provides that deferral, and the `Date.now()` calls inside `get`, `recordExchange` and the lazy sweep run only after it, so they cannot trigger the blocking-prerender insights.
4. Cookies are never read inside a `"use cache"` scope (`use-cache.md`, "Request-time APIs"). The design uses neither `use cache: private` nor `use cache: remote`, and passes no `Session_Id` into a cached function.
5. The Session_Store module registers its idle-sweep interval lazily on first `create()` and calls `.unref()` on the timer. Importing the module during `next build` prerendering therefore starts no timer and cannot keep the build process alive.

```mermaid
graph TD
    subgraph "Veil_Screen app/page.tsx (fully static)"
        VPage["Page: await getSpirits() (cached)"] --> Picker["SpiritPicker (client, props)"]
    end
    subgraph "Seance_Screen app/seance/page.tsx"
        SPage["Page (sync): static frame"] --> Susp1["Suspense fallback=SeanceSkeleton"]
        Susp1 --> SS["SeanceSession (async): cookies + Session_Store + redirect"]
        SS --> SB["SeanceStateBoundary (client): key=bfcacheId"]
        SB --> SC["SeanceClient (client): initial props from SS"]
        SC --> Board
        SC --> QF[QuestionForm]
        SC --> VM[VeilMeter]
        SC --> Susp2["Suspense fallback=ApparitionFallback"]
        Susp2 --> SL["SpiritLog (async): cookies + Session_Store"]
    end
```

| Location | Reads | Suspense boundary | Fallback | In the static shell |
|---|---|---|---|---|
| `app/layout.tsx` | Nothing from cookies or the store. Theme handling is client-side. | None needed. If a Session-dependent header is ever added to the layout, it needs its own boundary (`01-app/03-api-reference/03-file-conventions/layout.md`, "Interaction with `loading.js`"). | n/a | Whole layout |
| Veil_Screen `app/page.tsx` | Cached `getSpirits()` only. No cookie read. Session removal on re-selection happens in the Session_Route_Handler (13.19), not here. | None. | n/a | Entire page: heading, three Spirit cards with name, era and personality, the `SpiritPicker` markup. The page is prerendered. |
| Seance_Screen `app/seance/page.tsx` | Nothing directly. It is a synchronous component. | Outer boundary around `<SeanceSession />` | `SeanceSkeleton` | Page frame (title, link back, layout containers, background), the skeleton for the Board and question form (disabled, `aria-busy`), an inert decorative placeholder for the Veil_Meter (`aria-hidden`, no `meter` role and no value, so the shell never claims a Veil_Thickness), and the Apparition_Fallback for the log area. Static `metadata` only, no `generateMetadata`. |
| `SeanceSession` (outer, session-dependent) | `await cookies()`, then `Session_Store.get`. Redirects to `/` when the Session is missing or unknown (2.4). Builds `initial`: Spirit (from cached `getSpirit`), `status`, `veilThickness`, and for `closing`/`closed` Sessions the full `finalMessage` and recorded Exchanges (13.11). | The outer boundary above | `SeanceSkeleton` | Not in the shell. Streams in. |
| Board, QuestionForm, VeilMeter, "thin veil" state (9.9) | No server reads. They are Client Components under `SeanceClient` and take `initial` (hydration data) from the RSC payload of `SeanceSession`, then follow `done` frames (9.8). The thin-veil attribute is set on a wrapper inside `SeanceClient`. | Covered by the outer boundary | `SeanceSkeleton` | Neutral placeholders only. No Session-dependent value is ever baked into HTML that could be shared. |
| `SpiritLog` | `await cookies()`, then `Session_Store.getExchanges`. | Inner boundary, directly around `<SpiritLog />` inside `SeanceClient`'s children (8.2) | `ApparitionFallback` (8.3, 8.4); it also renders `LiveExchangeRow` as already specified | Only the fallback markup (via the outer `SeanceSkeleton`) |

Notes on the table:

- Both boundaries stay in the tree. The inner one is required by 8.2. The outer one is added because the page needs cookie and store data for `SeanceClient`'s initial props, and the `SeanceClient` subtree is the unit that owns stream state. Putting `SeanceClient` inside the outer boundary keeps one Server Component read per concern and keeps client state and context in one place.
- Cookie reads happen twice per request (outer and inner components). Both are cheap reads of the incoming cookie header, and neither is cached, so there is no stale-session risk.
- `SeanceSession` passes `sessionId`-independent data to `SeanceClient` only. `SeanceClient` never needs the cookie value, because the browser attaches it to `fetch("/api/ask")`.
- Redirect timing. `redirect()` from inside a boundary happens after the shell has started streaming, so it becomes a client-side redirect with status 200 instead of an HTTP redirect header (`streaming.md`, "The HTTP contract"; `01-app/03-api-reference/04-functions/redirect.md`). Requirement 2.4 says the visitor is redirected, which this satisfies. A true HTTP redirect would need Proxy (`streaming.md`), which is out of scope.

### 4. Route Handlers

- Both handlers export only `POST`. Non-`GET` methods are never cached, and only `GET` handlers follow the prerendering model (`01-app/01-getting-started/15-route-handlers.md`, "Route Handlers" and "With Cache Components"). The Suspense rule is about rendering and does not apply to them, and they may read and set cookies directly (`cookies.md`: `.set` and `.delete` only in a Server Function or Route Handler).
- The earlier `export const dynamic = "force-dynamic"` is removed from both handlers and from the Seance_Screen page, following the migration guide (`migrating-to-cache-components.md`).
- Reading `request.signal`, `request.json()`, `crypto.randomUUID()` and `Date.now()` inside a `POST` is request-time work and needs no handling.
- No `GET` handler exists. If one were added that read no request data, it would be prerendered at build time (`15-route-handlers.md`).

### 5. Navigation, Activity and client state

With Cache Components, client navigation hides the previous route with `<Activity>` rather than unmounting it. State is preserved, effects are cleaned up on hide and recreated on show, and up to 3 routes are kept (`cacheComponents.md`, "Navigation with Activity"; `preserving-ui-state.md`). Consequences:

- **New séance flow.** After a successful new-séance request the client navigates to `/`. The `/seance` route stays mounted but hidden, together with its reducer state (`finalText`, a `reconciling` row) and the New_Seance_Button. When the visitor then picks a Spirit and navigates to `/seance` by push, they must not see that old state. `SeanceStateBoundary` reads `useRouter().bfcacheId` and renders `<Fragment key={bfcacheId}>` around `SeanceClient`. The docs say `bfcacheId` changes when the segment is freshly created by a push or replace, and stays the same for back and forward navigation, `router.refresh()` and search-param or hash changes (`01-app/03-api-reference/04-functions/use-router.md`, `bfcacheId`; `preserving-ui-state.md`). A new séance therefore starts with an empty reducer, and `router.refresh()` does not reset the live exchange.
- **Back button after a new séance.** Back/forward restores the hidden route with its old state. The Session no longer exists, so the next question gets `401` and the client redirects to the Veil_Screen (existing error table). The design accepts this instead of adding a reset.
- **Stream reader and `AbortController`.** Because hiding does not unmount, the abort must be tied to effect cleanup, not to an unmount-only path. The reader effect's cleanup calls `abort()`, which runs when the route is hidden and covers navigation away (4.8, 8.12). The matchMedia listener and the transition-retry timers are also created in effects and cleaned up the same way.
- **Veil_Screen.** The `SpiritPicker` keeps its selection and error state while hidden. This is harmless because every selection creates a Session and supersedes the previous one (13.19).

### 6. Interaction with the in-progress exchange design

- `router.refresh()` re-fetches Server Components and merges the new payload without losing unaffected client state (`use-router.md`, `router.refresh()`), so the `SeanceClient` reducer, and with it the live row, survives the refresh. `initial` props change on refresh, but `useReducer` ignores them after mount, and the Board already prefers `state.finalText` while a stream is active.
- The refresh runs inside `startTransition`. It re-renders `SeanceSession` and `SpiritLog` inside their boundaries. The boundaries have stable positions and no changing `key`. The behavior that already-revealed content stays visible during a transition, so neither `SeanceSkeleton` nor `ApparitionFallback` reappears, is React's behavior and is not documented in the Next.js docs, so it is covered by a test (see Testing Strategy).
- `router.refresh()` clears the client cache for the route but does not invalidate the server-side cache (`use-router.md`). Nothing Session-related is cached on the server, so every refresh reads current Exchanges. The cached catalog is unaffected.
- `Apparition_Fallback` for `LiveExchangeRow` while suspended still works: both fallbacks are static client-renderable markup, and the live row is a Client Component from context.

### 7. Interaction with the `globalThis` in-memory Session_Store

- `cacheComponents` changes how rendering is cached, not the Node process model. Route Handlers, `SeanceSession` and `SpiritLog` still import the same module and share the `globalThis` singleton (see Research summary). Prerendering during `next build` runs in a separate process whose store is empty. Because every store read follows an `await cookies()` inside a boundary, nothing from that empty store is baked into a shell.
- The runtime `use cache` handler is also in-memory and per process (`use-cache.md`, "Runtime caching considerations"). It is not used for Session data, so the single-host assumption (Requirement 7) does not gain a second consistency concern.

### Requirement gaps and interpretations (Cache Components)

Requirements are unchanged. The design makes these choices where they are silent:

- No requirement mentions Cache Components, `"use cache"` or a static shell. They follow from 11.5 and the steering file. Requirement 2.2 is met through the cached catalog, and 8.2 and 8.3 are met by the inner boundary.
- Requirement 8.2 asks for a boundary around the Spirit_Log only. The outer boundary around `SeanceSession` is an additional design decision forced by the docs' rule for cookie reads, not by a requirement.
- Requirement 2.4 does not say whether the redirect is HTTP or client-side. See "Redirect timing" above.
- Requirement 9.8 (meter updates) and 9.9 (thin veil) only describe behavior after load, so they are served by client state under `SeanceClient`, not by static shell content.

## Components and Interfaces

### `SpiritProvider` (lib/provider/types.ts)

```ts
export interface SessionContext {
  sessionId: string
  exchangeCount: number
}

export interface SpiritProvider {
  reply(
    spirit: Spirit,
    question: string,
    session: SessionContext
  ): AsyncIterable<string>

  closing(spirit: Spirit, session: SessionContext): AsyncIterable<string>
}
```

- Both methods return an `AsyncIterable<string>` of text chunks (pre-`Stream_Chunker`; the provider is free to yield whole strings, and `Stream_Chunker` is what guarantees one-code-point granularity downstream).
- `ScriptedSpiritProvider` implements this by calling `Spirit_Engine.selectReply` / reading `Final_Message` from `Spirit_Catalog` and yielding the full string once; it performs no network I/O (5.3).
- Swapping `SpiritProvider` implementations requires no change to `Route_Handler`, `Board`, or `Spirit_Log` (5.7) because all three only depend on the interface and on the `Stream_Frame`-encoded bytes on the wire.

### `Spirit_Catalog` (lib/spirits/catalog.ts)

```ts
export interface ReplyTemplate {
  id: string
  text: string
  category?: "love" | "death" | "future" | "generic"
}

export interface Spirit {
  id: string
  name: string
  era: string
  personality: string
  script: ReplyTemplate[] // >= 8 distinct templates, categories disjoint across Spirits by id namespace
  finalMessage: string // non-empty, not present in any script
}

export const SPIRITS: readonly [Spirit, Spirit, Spirit]
```

`catalog.ts` is a plain data module. Server code reads it through the cached `getSpirits()` and `getSpirit(id)` in `lib/spirits/cached-catalog.ts` (`"use cache"` with `cacheLife("max")`, no Session, cookie, time or random access; see "Cache Components and Suspense Boundaries"). `Spirit` contains only serializable values so it can be returned from a cached function.

### `Spirit_Engine` (lib/spirits/engine.ts)

```ts
export function selectReply(spirit: Spirit, question: string): ReplyTemplate
export function computeVeilThickness(exchangeCount: number): number
```

- `selectReply`: scans `question` (case-insensitive) for keyword categories defined alongside each script (e.g. a `KEYWORDS: Record<Category, RegExp>` map); if a category matches and the Spirit's script has a template tagged with it, returns one deterministically chosen from that subset (e.g. by a stable hash of the question so repeated identical questions select the same template, satisfying determinism without needing a stored RNG seed); otherwise returns a `generic`-tagged template (6.4, 6.5).
- `computeVeilThickness(exchangeCount)`: pure function of the count only — `Math.max(0, 100 - exchangeCount * 10)`, so it is strictly decreasing per exchange until it hits 0 at `exchangeCount === 10`, then stays 0 (9.2–9.6, 9.10). Because it only takes the count, it is trivially a pure, deterministic, non-increasing-in-count function.

### `Stream_Chunker` (lib/stream/chunker.ts)

```ts
export function chunkText(text: string): string[]
```

- Iterates `text` with `Array.from(text)` (which is surrogate-pair aware per the JS string iterator) so each returned element is exactly one Unicode code point (4.4), and `chunks.join("")` reconstructs `text` exactly (4.3).

### `Stream_Frame` (lib/stream/frames.ts)

```ts
export type Segment = "reply" | "final"
export interface ChunkFrame {
  type: "chunk"
  segment: Segment
  chunk: string
}
// Control frame: sent once, only for the "reply" segment, after the Exchange is recorded.
export interface DoneFrame {
  type: "done"
  segment: "reply"
  exchangeId: string
  veilThickness: number // 0-100, lets the Veil_Meter update before the refresh lands
  closing: boolean // true when this Exchange brought the veil to 0
}
export type StreamFrame = ChunkFrame | DoneFrame

export function encodeFrame(frame: StreamFrame): Uint8Array // newline-delimited JSON line
export function decodeFrames(buffer: string): { frames: StreamFrame[]; rest: string }
```

- Wire format: newline-delimited JSON (`{"type":"chunk","segment":"reply","chunk":"H"}\n`), chosen over a hand-rolled binary framing because it is trivial to decode incrementally against arbitrary chunk boundaries from a `TextDecoderStream`, and because JSON string encoding already round-trips arbitrary Unicode code points (including ones outside the Basic Multilingual Plane, e.g. emoji) without extra escaping work.
- `decodeFrames` is a pure function from `(previously buffered text) + (newly arrived text)` to `(complete frames, leftover partial-line buffer)`, so the Board's stream reader just accumulates `rest` across reads.

### Route Handlers

- `app/api/session/route.ts`: exports only `POST` (no `dynamic`, `runtime` or other segment config, see "Cache Components and Suspense Boundaries"); `POST` handles both "create" (body has `spiritId`) and "new séance" (body has `action: "new"`) per the flows above; only this module (and `app/api/ask/route.ts`, which only reads the cookie) touches `cookies().set` / `cookies().delete`.
- `app/api/ask/route.ts`: exports only `POST` (no segment config); `POST` implements the streaming flow above using the `iteratorToStream` pattern from the Next.js docs, adapted to pull from `SpiritProvider` → `Stream_Chunker` → `encodeFrame`, with an abortable `pause` between chunks (step c2).

### Server Components

- `app/page.tsx`: async Server Component. It awaits the cached `getSpirits()` and renders the three Spirit cards and `SpiritPicker`. It reads no cookie, so the whole page is in the static shell.
- `app/seance/page.tsx`: a synchronous Server Component that renders the static frame and `<Suspense fallback={<SeanceSkeleton />}><SeanceSession /></Suspense>`. It reads no cookie itself.
- `components/seance/seance-session.tsx`: `async function SeanceSession()` reads the Session cookie via `cookies()` and then loads the Session (or redirects to `/` if missing/unknown — 2.4, a client-side redirect because it runs after streaming has started). It resolves the Spirit through the cached `getSpirit`, and renders `SeanceStateBoundary` > `SeanceClient` with server-known initial props (Spirit, status, `veilThickness`, and, for a `closing`/`closed` Session on reload, the full `finalMessage` and recorded `exchanges` so 12.17/13.11 are satisfied without re-streaming). Its children are `Board`, `QuestionForm`, `VeilMeter` and `<Suspense fallback={<ApparitionFallback />}><SpiritLog /></Suspense>`.
- `components/seance/seance-skeleton.tsx`: static fallback for the outer boundary. It contains no Session data and includes `ApparitionFallback` for the log area.
- `components/seance/spirit-log.tsx`: `async function SpiritLog()` — reads the Session cookie (`await cookies()` first, then the store; it is always rendered inside a `<Suspense>`), awaits `Session_Store.getExchanges(sessionId)`, and returns `<SpiritLogShell recordedIds={ids} recordedCount={n}><SpiritLogList exchanges={...} /></SpiritLogShell>` (newest first — 8.7). It holds no live streaming state. Revalidated by `router.refresh()` triggered from `SeanceClient` whenever an Exchange finishes recording (8.5), which re-runs this Server Component and streams its new output into the existing Suspense boundary.
- `components/seance/spirit-log-list.tsx`: pure presentational component, `(exchanges: Exchange[], inProgress: InProgressExchange | null) => JSX`, unit-testable with Vitest + Testing Library without any async rendering concerns.
- `components/seance/apparition-fallback.tsx`: static markup with an accessible label ("The spirit log is materialising…") satisfying 8.4.

### Client Components

- `components/seance/seance-state-boundary.tsx`: Client Component that renders `<Fragment key={bfcacheId}>` (from `useRouter()`) around `SeanceClient`, so a push navigation starts with fresh stream state while back/forward and `router.refresh()` keep it (Activity, see "Navigation, Activity and client state").
- `components/seance/seance-client.tsx`: owns the stream state (`useReducer(streamReducer)`, which holds the In_Progress_Exchange and the Final_Message text), the abort controller, the stream reader loop, reduced-motion detection (`matchMedia("(prefers-reduced-motion: reduce)")`), and the `useTransition` that wraps `router.refresh()`. It publishes the state and reduced-motion flag through a React context (`SeanceStreamContext`) consumed by `Board`, `SpiritLogShell`, `LiveExchangeRow`, `QuestionForm` and `VeilMeter`. It calls `router.refresh()` after an Exchange is durably recorded (the `done` frame) so the Spirit_Log Server Component re-fetches (8.5). The server page passes the Suspense-wrapped `SpiritLog` to it as `children`, so the Server Component stays a Server Component.
- `components/seance/spirit-log-shell.tsx`: Client Component rendered by `SpiritLog` around the server-rendered list. It reads the context, renders the Live_Exchange_Row above `children`, hides that row once its exchange id is in `recordedIds`, and renders the empty-state message only when `recordedCount === 0` and no live row is visible.
- `components/seance/live-exchange-row.tsx`: Client Component that renders the In_Progress_Exchange through the shared `ExchangeCard`. It has no state of its own. Disables the question input/submit while `status` is `closing`/`closed` (13.9) or while a reply is in flight (3.5).
- `components/seance/board.tsx`: renders the `aria-live="polite"` region, appends decoded frame chunks per segment, and (unless reduced motion is set) drives a lightweight planchette animation keyed off chunk arrival only — never introducing its own delay beyond the network arrival of the chunk (10.2, 10.3).
- `components/seance/new-seance-button.tsx`: shown once `status !== "open"` and the final message is fully displayed; posts the "new séance" request and navigates to `/` on success, or shows an inline error and stays enabled on failure (13.20).
- `components/veil-screen/spirit-picker.tsx`: renders the three Spirit cards as a `role="radiogroup"` of focusable, Enter/Space-activatable elements (2.5).

## In-Progress Exchange and the Live Spirit_Log Row

This section covers Requirements 8.9–8.14 together with 4.5–4.13, 10.1–10.4 and 13.x. The Spirit_Log is an async Server Component inside a Suspense boundary, so it cannot hold per-chunk state. The design splits the log into a server-rendered recorded list and a client-rendered live row, and joins them through one client state owner.

### 1. Ownership of the live text

| Concern | Owner |
|---|---|
| Stream reader loop, `AbortController`, frame decoding | `SeanceClient` |
| Live state (`StreamState`: In_Progress_Exchange and Final_Message text) | `SeanceClient`, via `useReducer(streamReducer)` from `lib/stream/live-exchange.ts` |
| Sharing | `SeanceStreamContext` read by `Board`, `Live_Exchange_Row` (through `SpiritLogShell`), `QuestionForm`, `VeilMeter` |
| Recorded list | `SpiritLog` (Server Component) rendering `SpiritLogList` |
| Visual placement of the live row | `SpiritLogShell`, directly above the recorded list in the same log container |

Layout produced by `SeanceSession`, which `app/seance/page.tsx` wraps in `<Suspense fallback={<SeanceSkeleton />}>` (the surrounding `SeanceStateBoundary` is omitted here):

```tsx
<SeanceClient initial={...}>            {/* client: state + context */}
  <Board />                              {/* client: reads context */}
  <QuestionForm />
  <section aria-label="Spirit log">
    <Suspense fallback={<ApparitionFallback />}>
      <SpiritLog />                      {/* server: renders <SpiritLogShell> around <SpiritLogList> */}
    </Suspense>
  </section>
</SeanceClient>
```

Rules:

- **One source of text.** The `Board` and the live row both read `state.live.reply`. Neither keeps its own copy, so they cannot diverge (4.10, 8.10).
- **Row creation.** The reducer creates the live row on the `open` action, which `SeanceClient` dispatches when the response arrives with status 200, before the first chunk (8.9: "begins streaming"). Responses with 400, 401 or 409 never create a row.
- **Final_Message is not an Exchange (8.13).** `final` chunk frames dispatch `final-chunk`, which appends only to `state.finalText`. The live row renders only `state.live`, so the Final_Message never appears in the log, and `state.live` is `null` (or `reconciling`, never `streaming`) while the `final` segment streams.
- **aria-live.** The `Board` region with `aria-live="polite"` is the only live region and announces both `reply` and `final` text (10.4). The live row is a normal list item with `aria-busy="true"` while `phase === "streaming"` and no `aria-live`, so screen readers do not announce the reply twice.
- **Reduced motion (10.1–10.3).** The reducer and the row apply each chunk immediately, so there is no per-character delay in either mode. Under the Reduced_Motion_Preference the row's decorative caret blink/pulse is removed and the planchette animation is disabled for both segments. Without the preference, the planchette animates towards chunks of both `reply` and `final` segments.

### 2. Replacing the live row with the recorded exchange

**Server side ordering.** The Route Handler records the Exchange first, then sends the `done` frame carrying the new `exchangeId` (Request flow, steps d and d2). A `done` frame therefore guarantees the Exchange is already readable by the next render of `SpiritLog`. For a closing Exchange the order is: `reply` chunks, record, `done` (`closing: true`), `final` chunks, end.

**Client mechanism.**

1. Chunk frames of the `reply` segment dispatch `reply-chunk`; the live row grows.
2. The `done` frame dispatches `done(exchangeId)`. The row moves to `phase: "reconciling"`, stays mounted, and keeps the full reply text. The submit control is re-enabled for an open Session; it stays disabled when `closing` is true (13.9). The Veil_Meter takes `veilThickness` from the frame.
3. `SeanceClient` calls `startTransition(() => router.refresh())`. For a closing Exchange the refresh is deferred until the `final` segment ends (stream end, error or abort). This prevents the refreshed page props, which already describe a closed Session with a full Final_Message, from replacing the text still being streamed (13.5, 13.11); the Board always shows `state.finalText` while the stream is active and ignores the page's `finalMessage` prop.
4. The refreshed `SpiritLog` renders `SpiritLogShell` with a new `recordedIds` prop and a new `SpiritLogList` child in the **same render pass**. `SpiritLogShell` computes `visibleLiveExchange(state, recordedIds)` during render: the row is hidden when `state.live.exchangeId` is in `recordedIds`. Because the hidden live row and the new list item are produced by the same React commit, there is no frame with zero rows or two rows.
5. A layout effect in `SpiritLogShell` then dispatches `reconciled(recordedIds)`, which sets `state.live` to `null` so a later render cannot resurrect the row. The row is already invisible at that point, so this is only cleanup.

**No flash.**

- *Transition.* `router.refresh()` runs inside `startTransition`. React keeps the already revealed Spirit_Log on screen while the refreshed Server Component payload loads and does not re-show the Suspense fallback for content that was already revealed, so the Apparition_Fallback does not reappear on refresh. The Suspense boundary and its position in the tree are stable (no changing `key`), which is required for this behavior.
- *Matching markup.* `LiveExchangeRow` and `SpiritLogList` items both render `ExchangeCard`, so the question, reply, Spirit name and spacing are identical and the swap does not change height. The streaming caret is absolutely positioned and does not affect layout.
- *Stable keys.* Items in `SpiritLogList` use `key={exchange.id}`. The live row and the recorded item live in different parents (`SpiritLogShell` versus `children`), so React does not reuse DOM between them. Visual continuity therefore comes from the identical markup and the single-commit swap, not from DOM reuse.
- *Suspense fallback during the first load.* If the visitor submits while `SpiritLog` is still suspended, the live row would be invisible inside the boundary. `ApparitionFallback` therefore also renders `LiveExchangeRow` above its placeholder. This is the only case in which the row remounts; the row is stateless, so no text is lost.

**Dedupe by id, not by count.** After the 50-Exchange cap, `recordedCount` stays 50 when a new Exchange is recorded, so comparing lengths would not detect the new item. The id comparison is unaffected because the cap discards the oldest Exchange and the newest one is always present in the list (Property 31).

**Ordering relative to the Final_Message and the empty state.**

- While the Final_Message streams, the closing Exchange's live row stays visible in `reconciling` phase, with its full reply text. The refresh for that Exchange runs when the `final` segment ends, so the row is replaced by the recorded item then.
- The empty-state message is rendered by `SpiritLogShell` only when `recordedCount === 0` and `visibleLiveExchange(...)` is `null`, so it never shows while a live row exists, and it does not flash between the live row being hidden and the first item appearing, because both change in the same commit.
- If the refreshed list still lacks the id (for example a slow render), the row stays visible. `SeanceClient` retries `router.refresh()` up to two more times, one after each transition ends. If the id is still absent it shows the inline notice "The log could not be refreshed" and keeps the row, which then disappears the first time any later refresh includes its id. A new `open` action replaces any unreconciled row.

### 3. Errors and aborts

On any failure of the `reply` segment, `SeanceClient` dispatches `fail`, which sets `state.live` to `null` (the row is still `streaming`) and leaves `state.finalText` untouched. It then shows an inline, in-character error message next to the Board (4.9), re-enables the input and submit control (unless the Session is closing or closed), and issues one reconciling `startTransition(router.refresh)`. The log renders only recorded Exchanges because the live row exists only in `state.live`.

| Case | Client behavior | Server behavior |
|---|---|---|
| Non-2xx before the stream opens (400, 401, 409), or `fetch` rejects | No live row was created; inline error; input re-enabled; on 401 redirect to the Veil_Screen | Nothing recorded |
| Stream opens, error before the first chunk | `fail`: row removed, inline error | Provider error before the first chunk: `controller.error`; nothing recorded (4.7) |
| Mid-reply error | `fail`: row and partial text removed, no partial text anywhere in the log | Nothing recorded (4.7) |
| User abort or navigation away | `AbortController.abort()` from the reader effect's cleanup and on `pagehide`. Under Activity the route is hidden, not unmounted, but effects are cleaned up on hide, so the cleanup still runs. The state survives while hidden, so `fail` is dispatched on abort | `request.signal` aborts, provider cancelled, nothing recorded (4.8) |
| Stream ends without a `done` frame (truncated or errored after the server recorded) | Treated as a failure: `fail`, error message, then the reconciling refresh. If the server did record the Exchange, the refreshed log shows it exactly once from the server list; the client never inserts it itself | Exchange may exist; id is unknown to the client, so there is nothing to dedupe against, and the server list is authoritative |
| `done` received, then the refresh fails | The row stays in `reconciling` with the full text, retries as described above; no duplicate is possible because dedupe is by id | Exchange recorded |
| Error or abort during the `final` segment | The recorded Exchange stays and is shown once (the `done` frame was already processed). `state.live` is not cleared by `final` failures. `SeanceClient` runs the deferred refresh; the server Session is `closed`, so the page props carry the full `finalMessage`, which replaces the partial streamed text on the Board and the New_Seance_Button is shown (13.7, 13.11) | Exchange kept; Session marked `closed` (13.7) |

### Requirement gaps and interpretations

Requirements are unchanged. The design makes these choices where they are silent or ambiguous:

- **`done` control frame.** Requirement 4.11 describes frames only as carrying one chunk with a `reply` or `final` label. The design adds a `done` frame, sent once per reply segment, to give the client the recorded Exchange id (needed for 8.11 "exactly once"). The `final` segment has no `done` frame. Property 7 covers it.
- **Exchange id.** Requirement 7.5 requires each returned Exchange to equal the recorded Exchange. The server assigns `id` when recording and returns the stored value, so equality still holds. The `id` field is new in the data model.
- **When the reply segment is "complete" (4.6, 4.8, 4.10).** The Exchange is recorded after the last chunk is produced and before the `done` frame is enqueued. An abort that is observed before recording prevents recording (4.8). An abort after recording does not undo it.
- **8.9 "begins streaming".** Interpreted as the moment the client receives the 200 response, before the first chunk.
- **13.10 with an interrupted Final_Message.** The requirement shows the New_Seance_Button once the Final_Message is "fully displayed". If the `final` segment errors or aborts, the Session is already `closed` (13.7), so the design shows the full stored Final_Message from the refreshed page props, as for a reload (13.11), and then shows the button.

## Data Models

```ts
// lib/session/types.ts
export type SessionStatus = "open" | "closing" | "closed"

export interface Exchange {
  id: string // assigned by Session_Store.recordExchange (crypto.randomUUID), unique within the store
  question: string
  reply: string
  spiritId: string
  timestamp: number // epoch ms
}

export interface Session {
  id: string
  spiritId: string
  exchanges: Exchange[] // capped at 50, oldest discarded first
  exchangeCount: number // monotonically increasing, uncapped (12.12)
  veilThickness: number // 0-100, derived from exchangeCount via Spirit_Engine
  status: SessionStatus
  finalMessage: string | null // set once status becomes "closing"
  lastActivity: number // epoch ms, drives the 60-minute idle sweep
}
```

`Session_Store` (lib/session/store.ts) responsibilities:

```ts
export class SessionStore {
  create(spiritId: string): Session
  get(sessionId: string): Session | undefined
  recordExchange(
    sessionId: string,
    question: string,
    reply: string
  ): { session: Session; exchange: Exchange } // exchange.id feeds the done frame
  beginClosing(sessionId: string, finalMessage: string): void
  finishClosing(sessionId: string): void
  remove(sessionId: string): void
  sweepIdle(now: number): void
}
```

Client-side live state (`lib/stream/live-exchange.ts`, pure, no React imports):

```ts
export interface LiveExchange {
  question: string
  spiritId: string
  spiritName: string
  reply: string
  phase: "streaming" | "reconciling"
  exchangeId: string | null // set by the done frame
}
export interface StreamState {
  live: LiveExchange | null
  finalText: string // Final_Message text; never part of an Exchange
}
export type StreamAction =
  | { type: "open"; question: string; spiritId: string; spiritName: string }
  | { type: "reply-chunk"; chunk: string }
  | { type: "final-chunk"; chunk: string }
  | { type: "done"; exchangeId: string }
  | { type: "fail" } // error, abort, or stream ended without done
  | { type: "reconciled"; recordedIds: readonly string[] }

export function streamReducer(state: StreamState, action: StreamAction): StreamState
export function visibleLiveExchange(
  state: StreamState,
  recordedIds: readonly string[]
): LiveExchange | null // null once live.exchangeId is in recordedIds
```

Reducer semantics: `open` replaces `live` with an empty streaming row and leaves `finalText` alone; `reply-chunk` appends only while `live.phase === "streaming"` and is otherwise ignored; `final-chunk` appends only to `finalText`; `done` applies only to a streaming row; `fail` sets `live` to `null` only when the row is `streaming` (a `reconciling` row already has a recorded Exchange and is kept, which covers failures during the `final` segment) and always leaves `finalText`; `reconciled` sets `live` to `null` only when its `exchangeId` is in `recordedIds`.

- `recordExchange` appends an `Exchange`, increments `exchangeCount` (uncapped), trims `exchanges` to the most recent 50 if needed, recomputes `veilThickness` via `computeVeilThickness(exchangeCount)`, updates `lastActivity`, and returns the updated Session so the caller can detect the 0-crossing and transition to `closing`.
- Idle sweep (60 minutes, 7.7) runs lazily on each `get`/`recordExchange` call (checking `lastActivity`) plus an interval timer registered once on the `globalThis` singleton, so Sessions are removed even without traffic.
- `Session_Store` is the `globalThis`-backed singleton described in the Research section; a server restart creates a fresh empty store, so all previously issued `Session_Id`s become unknown (7.9).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Reflection on Redundant Properties

Before finalizing, several prework-identified properties were merged to avoid redundancy:

- 4.11 (frame decode/attribution) is subsumed by 4.12's round-trip property — kept as **Property 7** only.
- 4.10 and 8.10 (displayed text equals chunks-so-far) are folded into **Property 6** (chunk-append order/accumulation), parametrized over segment.
- 5.6 and 6.2 (reply drawn from / selected only from the bound Spirit's script) are the same guarantee at two call sites — kept as **Property 2**.
- 7.4 and 7.5 (order-preservation and round-trip) and 7.8 (50-cap truncation) are one property with a generator spanning sequence lengths above and below 50 — **Property 12**.
- 9.1, 9.3, 9.4, 9.5, 9.6 (bounds, determinism, monotonicity, strict decrease under 10, zero at/after 10) describe one "veil curve" — merged into **Property 15**.
- 4.13, 13.1, 13.3, 13.4 (final frames only after the closing exchange, and only then) are one ordering/gating property — **Property 18**.
- 13.8 and 9.10 (final segment never changes exchange accounting or Veil_Thickness) merged into **Property 20**.
- 2.3, 13.18 (creation invariants plus id freshness across repeated creations) merged into **Property 1**.
- 8.6 and 8.7 (required fields present, newest-first order) merged into **Property 13**.

### Properties

### Property 1: Session creation invariants and id freshness

*For any* known `spiritId` from the Spirit_Catalog, `SessionStore.create(spiritId)` SHALL return a Session with a non-empty `id`, `spiritId` equal to the input, `exchanges` equal to `[]`, `exchangeCount` equal to `0`, `veilThickness` equal to `100`, and `status` equal to `"open"`; and for any two such creations, the two returned `id`s SHALL differ.

**Validates: Requirements 2.3, 13.18**

### Property 2: Replies are drawn only from the bound Spirit's script

*For any* Spirit in the Spirit_Catalog and any question string, `selectReply(spirit, question)` SHALL return a `ReplyTemplate` whose `id` appears in `spirit.script`.

**Validates: Requirements 5.6, 6.2**

### Property 3: Unknown or missing Session is treated as invalid

*For any* string that does not match a `Session_Id` currently held by the `Session_Store`, looking up that string SHALL be treated as having no valid Session (the Seance_Screen redirects to the Veil_Screen, and the Route_Handler/Session_Route_Handler reject the request).

**Validates: Requirements 2.4, 7.3**

### Property 4: Valid submission forwards exactly the trimmed question

*For any* string, if its trimmed form has length between 1 and 280 inclusive, submitting it SHALL send exactly the trimmed form to the Route_Handler; if its trimmed form is empty, the Seance_Screen SHALL NOT send a request and SHALL leave the input unchanged.

**Validates: Requirements 3.2, 3.3**

### Property 5: Over-length questions are rejected with 400

*For any* string whose trimmed length exceeds 280 characters, `POST` to the Route_Handler with that string as the question SHALL respond with HTTP status 400 and a JSON error body, for any open Session.

**Validates: Requirements 3.4**

### Property 6: Chunk accumulation preserves order within a segment

*For any* ordered sequence of chunks delivered for a single segment (`reply` or `final`), `streamReducer` applied from an opened live row (for `reply`) or from an empty `finalText` (for `final`) SHALL, after each chunk, hold exactly the concatenation of all chunks received so far for that segment, in the order received, with no chunk reordered, dropped, or duplicated; the Board and the In_Progress_Exchange row render this same state value.

**Validates: Requirements 4.5, 4.10, 8.10, 13.5**

### Property 7: Stream_Frame round trip

*For all* ordered sequences of frames, where each frame is either a chunk frame `(segment, chunk)` drawn from `{"reply", "final"}` × arbitrary strings or a `done` frame with an arbitrary exchange id, veil thickness in `[0, 100]` and `closing` flag, encoding the sequence as Stream_Frames and then decoding the resulting bytes (including when delivered split across arbitrary byte-boundary reads) SHALL yield the original frames in the original order, with each chunk attributed to its original segment.

**Validates: Requirements 4.11, 4.12**

### Property 8: Stream_Chunker concatenation round trip

*For any* string, concatenating `chunkText(string)` in order SHALL produce exactly the original string.

**Validates: Requirements 4.3**

### Property 9: Stream_Chunker is one-code-point and surrogate-safe

*For any* string (including strings containing astral-plane characters made of surrogate pairs) and for each Spirit's `finalMessage` in the Spirit_Catalog, every element of `chunkText(string)` SHALL contain exactly one Unicode code point, so no surrogate pair is ever split across two chunks.

**Validates: Requirements 4.4**

### Property 10: Successful reply recording is exact and singular

*For any* Spirit, open Session, and valid (1–280 trimmed) question, after the Route_Handler's reply segment completes successfully, the `Session_Store` SHALL contain exactly one new Exchange for that request whose `reply` field equals the exact text displayed by the Board for that segment.

**Validates: Requirements 4.6, 4.10**

### Property 11: Failure or abort before completion records nothing

*For any* Spirit, open Session, and valid question, if the configured SpiritProvider's reply stream fails, or the request is aborted, before the reply segment completes, the `Session_Store` SHALL NOT contain a new Exchange for that request.

**Validates: Requirements 4.7, 4.8**

### Property 12: Session_Store record/read round trip, ordering, and 50-cap truncation

*For any* Session and any ordered sequence of N recorded Exchanges (including N greater than 50), reading the Session's Exchanges afterward SHALL return exactly `min(N, 50)` Exchanges, each equal to one of the recorded Exchanges, in the same relative order they were recorded, and consisting of the `min(N, 50)` most recently recorded Exchanges.

**Validates: Requirements 7.4, 7.5, 7.8**

### Property 13: Exchange isolation across Sessions

*For any* two Sessions with distinct `Session_Id`s and any two independently generated sequences of Exchanges recorded into each, recording Exchanges into one Session SHALL NOT alter the Exchanges, `exchangeCount`, or `veilThickness` of the other Session.

**Validates: Requirements 7.6**

### Property 14: Exchange count is monotonic and cap-independent

*For any* Session and any sequence of N recorded Exchanges, after each recording the Session's `exchangeCount` SHALL equal the number of Exchanges recorded so far (uncapped), and SHALL never decrease, even once N exceeds 50.

**Validates: Requirements 7.12**

### Property 15: Spirit_Log renders all Exchanges with required fields, newest first, with In_Progress_Exchange on top

*For any* list of recorded Exchanges and an optional In_Progress_Exchange, rendering the Spirit_Log SHALL display every recorded Exchange with its question, its reply, and the name of the Spirit that replied, ordered from the most recently recorded Exchange to the least recently recorded, and, when an In_Progress_Exchange is present, SHALL display it above all recorded Exchanges.

**Validates: Requirements 8.6, 8.7, 8.9**

### Property 16: In_Progress_Exchange resolves to exactly one rendered Exchange

*For any* stream state whose live row is `reconciling` with exchange id `X`, and *for any* list of recorded Exchange ids (of any length up to 50, with or without `X`), the number of rendered rows for `X` (recorded items with id `X` plus the row returned by `visibleLiveExchange`) SHALL equal exactly 1; in particular, the live row is hidden if and only if `X` is in the recorded ids, so the exchange is never rendered both as an In_Progress_Exchange and as a recorded Exchange, and never zero times.

**Validates: Requirements 8.11**

### Property 17: Veil_Thickness curve is a pure, bounded, non-increasing, threshold function of exchange count

*For any* non-negative integer exchange count `n`, `computeVeilThickness(n)` SHALL be an integer in `[0, 100]`; calling it twice with the same `n` SHALL yield the same result; for any `n >= 1`, `computeVeilThickness(n) <= computeVeilThickness(n - 1)`; for any `n` with `0 <= n < 10`, `computeVeilThickness(n) > computeVeilThickness(n + 1)`; and for any `n >= 10`, `computeVeilThickness(n) SHALL equal 0`.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6**

### Property 18: Veil_Meter accessible value matches thickness

*For any* integer Veil_Thickness in `[0, 100]`, rendering the Veil_Meter SHALL expose an element with role `meter`, minimum `0`, maximum `100`, and current value equal to that Veil_Thickness; and the "thin veil" visual state SHALL be applied if and only if the Veil_Thickness is less than or equal to 30.

**Validates: Requirements 9.7, 9.9**

### Property 19: Final frames appear exactly once, only after the closing Exchange, and only after all reply frames

*For any* Session and sequence of recorded Exchanges, a single Route_Handler response SHALL contain zero `final` frames unless that response's reply segment is the Exchange whose recording brings `Veil_Thickness` to 0, in which case the response SHALL contain all of its `reply` frames before any of its `final` frames, and no earlier response for the same Session SHALL contain `final` frames.

**Validates: Requirements 4.13, 13.1, 13.3, 13.4**

### Property 20: The Final_Message segment never changes exchange accounting

*For any* Session whose closing Exchange has just been recorded, successfully streaming, failing, or aborting the `final` segment SHALL leave `exchangeCount`, the stored `exchanges` list, and `veilThickness` exactly as they were immediately after the closing Exchange was recorded.

**Validates: Requirements 9.10, 13.8**

### Property 21: Final_Message streams verbatim through the full pipeline

*For each* Spirit in the Spirit_Catalog, streaming its `finalMessage` through the `ScriptedSpiritProvider.closing` method, the Stream_Chunker, Stream_Frame encoding, and Stream_Frame decoding SHALL yield text equal to that Spirit's `finalMessage` exactly, and that text SHALL equal the Spirit's `finalMessage` as declared in the Spirit_Catalog (so `closing()` never streams script text).

**Validates: Requirements 5.9, 13.3**

### Property 22: Requests against a Closing or Closed Session are rejected without side effects

*For any* question string and any Session whose status is `"closing"` or `"closed"`, `POST` to the Route_Handler SHALL respond with HTTP status 409, SHALL NOT invoke the SpiritProvider, and SHALL NOT record an Exchange or change `veilThickness`.

**Validates: Requirements 13.12, 13.14**

### Property 23: Closed-session reload exposes complete, non-streamed state

*For any* Closing_Session or Closed_Session with an arbitrary recorded Exchange history, requesting the Seance_Screen SHALL yield initial state containing the complete `finalMessage` (not re-streamed), all recorded Exchanges, a `veilThickness` of 0, and the New_Seance_Button shown.

**Validates: Requirements 13.11**

### Property 24: New-séance requests are authorized strictly by Session status

*For any* Session state space of `{unknown Session_Id, open Session, closing Session, closed Session}`, a new-séance request SHALL: respond 401 and mutate nothing for an unknown `Session_Id`; respond 409 and mutate nothing for an open Session; and, for a closing or closed Session, remove that Session from the `Session_Store`, clear the Session cookie, and respond 200, without creating a new Session or binding a Spirit.

**Validates: Requirements 13.16, 13.21, 13.22**

### Property 25: Creating a Session always supersedes any Session named by the incoming cookie

*For any* existing Session (of any status) named by the Session cookie on a creation request, creating a new Session SHALL remove that existing Session from the `Session_Store` before or as part of creating the new one, and the new Session's `id` SHALL differ from the removed Session's `id`.

**Validates: Requirements 13.19**

### Property 26: Swapping SpiritProvider implementations does not change downstream handling

*For any* two SpiritProvider implementations (the default `ScriptedSpiritProvider` and an arbitrary test-double provider) that yield the same sequence of text chunks for `reply` or `closing`, the Route_Handler's emitted Stream_Frames (segments and chunk text) SHALL be identical, independent of which provider produced the chunks.

**Validates: Requirements 5.7**

### Property 27: ScriptedSpiritProvider is deterministic and always non-empty

*For any* Spirit, question string, and Session context, calling `ScriptedSpiritProvider.reply` twice with identical inputs SHALL yield identical, non-empty concatenated text, and calling `ScriptedSpiritProvider.closing` twice with identical inputs SHALL yield identical text.

**Validates: Requirements 5.4, 5.5**

### Property 28: Keyword categories route to tagged templates; unmatched questions get generic templates

*For any* Spirit and any question constructed to contain a keyword from a defined category (love, death, or future), `selectReply` SHALL return a template tagged with that category from the Spirit's script; *for any* question constructed to avoid every defined keyword, `selectReply` SHALL return a template tagged `generic` from the Spirit's script.

**Validates: Requirements 6.4, 6.5**

### Property 29: Failure or abort clears an unrecorded live row and leaves the log unchanged

*For any* stream state whose live row is `streaming` with any partial reply text and any `finalText`, applying `fail` SHALL yield `live === null`, an unchanged `finalText`, and no row from `visibleLiveExchange` for any recorded ids; and *for any* `reconciling` row, applying `fail` SHALL leave the row unchanged (the Exchange is already recorded).

**Validates: Requirements 4.7, 4.8, 4.9, 8.12, 8.14**

### Property 30: Final_Message chunks never enter the live exchange

*For any* sequence of `open`, `reply-chunk`, `final-chunk`, `done`, `fail` and `reconciled` actions, `state.live.reply` SHALL equal the concatenation of the `reply-chunk` chunks applied since the most recent `open` while the row was streaming, `state.finalText` SHALL equal the concatenation of all `final-chunk` chunks, and no `final-chunk` SHALL change `state.live`.

**Validates: Requirements 8.13, 13.5, 13.8**

### Property 31: The newest recorded Exchange id is always present after the cap

*For any* Session and any sequence of N recorded Exchanges (including N greater than 50), every `id` returned by `recordExchange` SHALL be unique within the Session, and immediately after each recording the returned list SHALL contain the `id` of that newest Exchange as its most recent entry.

**Validates: Requirements 7.8, 8.11**

### Property 32: Done frame follows recording and precedes final frames

*For any* Spirit, open Session and valid question whose reply completes, the Route_Handler's frame sequence SHALL contain exactly one `done` frame; at the moment the `done` frame is emitted the `Session_Store` SHALL already contain an Exchange whose `id` equals the frame's `exchangeId` and whose `reply` equals the concatenation of the `reply` chunk frames; the `done` frame SHALL come after all `reply` chunk frames and before every `final` frame; and the sequence SHALL contain no `done` frame when the reply segment fails or is aborted before recording.

**Validates: Requirements 4.6, 4.10, 4.13, 8.11, 13.3**

### Property 33: Reconciliation is idempotent and ignores unrelated ids

*For any* stream state and any list of recorded ids, applying `reconciled(ids)` twice SHALL yield the same state as applying it once; and when the live row's `exchangeId` is not in `ids` (or is `null`), `reconciled(ids)` SHALL leave the state unchanged.

**Validates: Requirements 8.11, 8.12**

## Error Handling

| Failure | Where detected | Response / behavior |
|---|---|---|
| Unknown or missing Session cookie on `/api/ask` or `/api/session` (new séance) | Route Handler, before any mutation | `401` JSON `{ "error": "..." }`; no provider call, no store mutation |
| Session is `closing`/`closed` and a question arrives | Route Handler, before provider call | `409` JSON error; no provider call, no Exchange recorded |
| New-séance request for a Session that is not `closing`/`closed` | Session_Route_Handler | `409` JSON error; no removal/creation |
| Question invalid (empty after trim, or >280 chars after trim) | Client (empty case) and Route Handler (length case) | Client: keep input, show validation message, no request sent. Server: `400` JSON error if an over-length request is sent anyway (defense in depth) |
| Unknown `spiritId` on Session creation | Session_Route_Handler | Non-2xx JSON error; Veil_Screen shows an error, all Spirits remain selectable |
| `SpiritProvider.reply` throws/rejects mid-stream | Route Handler's stream controller | `controller.error(...)` is called, terminating the HTTP response with an error after already-sent bytes; no Exchange recorded; Board shows an in-character error message and re-enables the submit control on `fetch` rejection/stream error |
| Browser aborts the request (`AbortController.abort()`, e.g. navigation away or explicit cancel) | `request.signal` listener wired into the async generator driving the stream | Generator stops pulling from the provider and returns without recording an Exchange (if abort is during the reply segment) or without emitting further `final` frames while keeping the already-recorded Exchange and marking the Session `closed` (if abort is during the final segment) |
| `SpiritProvider.closing` throws/rejects mid-`final`-segment | Route Handler's stream controller | Stream ends (closed, not errored, since the reply Exchange already succeeded); Session marked `closed`; already-recorded Exchange is kept; Board shows whatever partial Final_Message text arrived, without implying the reply failed |
| Reply-segment stream error or abort, seen by the client (before the first chunk, mid-reply, or truncated without a `done` frame) | `SeanceClient` stream reader | `fail` removes the live row and its partial text; inline in-character error near the Board; input re-enabled; one reconciling `router.refresh()` in a transition so a server-recorded Exchange (if any) appears once from the server list; see "Errors and aborts" |
| `done` frame received but `router.refresh()` does not yet list the id | `SpiritLogShell` / `SeanceClient` | Live row stays `reconciling` with full text; up to two retries; then inline notice, row stays until a later refresh includes its id; no duplicate possible (dedupe by id) |
| Error or abort during `final` segment (client side) | `SeanceClient` | Live row and recorded Exchange unaffected (shown once); deferred refresh runs; page props supply the full `finalMessage` and the New_Seance_Button |
| Abort observed after the Exchange was recorded but before `done` is sent | Route Handler | Exchange stays recorded (no undo); client sees a truncated stream, treats it as a failure, and the reconciling refresh shows the Exchange once |
| Concurrent second request racing a Session's closing transition | `Session_Store.recordExchange`, guarded by checking `status === "open"` at the moment of recording | If the Session has already transitioned to `closing`/`closed` by the time a different in-flight request tries to record, that record is rejected and no Exchange is added for it |
| Runtime data or uncached data accessed outside `<Suspense>` (`cookies()` or a Session_Store read in `app/page.tsx`, `app/seance/page.tsx` or a layout; `Date.now()`, `Math.random()` or `crypto.randomUUID()` during render) | `next build` prerendering, and the dev overlay as a blocking-route insight (`08-caching.md`; `streaming.md`, "When to use `loading.js` vs `<Suspense>`"; `cookies.md`) | Build fails with the blocking route error. Fix by moving the read into `SeanceSession` or `SpiritLog` (inside the boundaries in the table), not by exporting `dynamic`, by setting `instant = false` or by adding `"use cache"`. Per-request random or time values call `connection()` first inside a boundary |
| `cookies()` or a Session_Store read inside a `"use cache"` function | `next-request-in-use-cache` error (`use-cache.md`, "Request-time APIs") | Not allowed. On a dynamically rendered route this can pass `next build` and fail under `next start`, so a source-scan test guards it. Read the value outside the cached scope and pass a serializable argument |
| `redirect("/")` for a missing Session inside `SeanceSession` | Render after the shell has started streaming (`streaming.md`, "The HTTP contract"; `redirect.md`) | Becomes a client-side redirect with status 200 (2.4), not an HTTP redirect header |
| Hidden `/seance` route restored by back/forward after a new séance | Client Activity state (`cacheComponents.md`, "Navigation with Activity") | Old state shows; the next request gets `401` and the client redirects to the Veil_Screen |
| Idle Session (60 minutes with no activity) | `Session_Store` sweep (lazy check on access + periodic timer) | Session removed; subsequent requests see it as unknown (`401`/redirect) |
| Server process restart | Fresh `globalThis`-backed `SessionStore` on next boot | All previously issued `Session_Id`s are unknown; requests redirect/`401` as for any unknown Session |

## Testing Strategy

**Tooling**: Vitest (`vitest --run` for CI/non-watch execution) with `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/dom`, and `vite-tsconfig-paths` (so the `@/` alias resolves identically to application code), plus `fast-check` for property-based tests, per the Next.js Vitest testing guide. Per that guide's explicit limitation, async Server Components (`SpiritLog`) are not rendered directly in Vitest; instead:
- Its data-fetching logic is tested as plain async functions against `Session_Store` / `Spirit_Engine` (no React involved).
- Its rendering logic is tested through the extracted synchronous `SpiritLogList` presentational component.

**Property tests** (fast-check, ≥100 runs each, tagged `Feature: seance-haunted-app, Property N: <text>`):
Properties 6, 16, 29, 30 and 33 test the pure `streamReducer` and `visibleLiveExchange` in `lib/stream/live-exchange.test.ts` with generated action sequences. Property 31 lives in `lib/session/store.test.ts`. Property 32 lives in `app/api/ask/route.test.ts` and uses a spy `SessionStore` to check that the Exchange exists when the `done` frame is read.

Each of Property 1–33 above is implemented as a single fast-check property test in the module closest to the code it exercises (`lib/session/store.test.ts`, `lib/spirits/engine.test.ts`, `lib/stream/chunker.test.ts`, `lib/stream/frames.test.ts`, `lib/provider/scripted-provider.test.ts`, `app/api/ask/route.test.ts`, `app/api/session/route.test.ts`, `components/seance/spirit-log-list.test.tsx`, `components/seance/veil-meter.test.tsx`, `components/seance/seance-client.test.tsx`). Provider-level tests (Property 11, 26) use a controllable fake `SpiritProvider` (an async generator the test can make throw or stall) rather than any network call, keeping iteration cost low. Route Handler tests construct `Request`/`Response` objects directly and drain the returned `ReadableStream` with a `TextDecoderStream` to assert on frames.

**Unit / example tests** (Vitest, Testing Library for components):
- Spirit_Catalog invariants: exactly 3 Spirits with non-empty fields (2.1), ≥8 templates per script (6.1), script-id disjointness across Spirits (6.3), exactly one non-empty `finalMessage` per Spirit not present in any script (13.2).
- Veil_Screen: renders the 3 Spirits (2.2), keyboard selection via Tab/Enter/Space (2.5), error UI with Spirits still selectable on creation failure (2.6).
- Session cookie: `Set-Cookie` has `HttpOnly` and `SameSite=Lax` on creation (7.2); cookie cleared on a successful new-séance request; a static source scan test asserts no file under `components/` or any `page.tsx`/Server Component calls `cookies().set`/`cookies().delete` (7.10, 11.1).
- Fresh-store restart scenario: a new `SessionStore` instance treats a previously-valid id as unknown (7.9).
- Idle sweep: using fake timers, a Session untouched for ≥60 minutes is removed; one just under 60 minutes is kept (7.7).
- Seance_Screen/Board: submit disabled while streaming and re-enabled + input cleared on completion (3.1, 3.5, 3.6); in-character error message and re-enabled submit on stream error (4.9); `aria-live="polite"` region present (10.4); reduced-motion flag disables decorative animation classes and removes added per-chunk delay in both states (10.1–10.3); keyboard reachability and visible focus indicator across all interactive controls (10.6).
- Spirit_Log/Apparition_Fallback: Suspense boundary composition in the page (8.2); fallback renders with an accessible "materialising" label (8.4, 8.3); empty-state message when there are no Exchanges and no In_Progress_Exchange (8.8, edge case); In_Progress_Exchange removed on error/abort before completion (8.12, edge case); completed reply Exchange still shown exactly once if the final segment errors/aborts (8.14, edge case); no Final_Message ever rendered as an Exchange and no In_Progress_Exchange exists during the final segment (8.13).
- Live row and swap (`spirit-log-shell.test.tsx`, `seance-client.test.tsx`, with a mocked `router.refresh` and a fake stream): the live row renders above the list and before the first chunk after the 200 response (8.9); it shows the Spirit name and updates per chunk (8.10); on `done` it stays mounted with full text; when the shell is re-rendered with `recordedIds` containing the id, the same render output has exactly one card for that Exchange (8.11); `refresh` is called inside a transition and the Apparition_Fallback is not shown again on refresh; the cap case (50 recorded, new id replaces oldest) still swaps; the empty-state message never appears while a live row is visible (8.8); the live row is rendered inside `ApparitionFallback` while the log is suspended.
- Failure paths: error before the first chunk, mid-reply error, abort, and a stream that ends without `done` each remove the live row, show the inline error, re-enable the input, and trigger one reconciling refresh (8.12, 4.9); a recorded-but-no-`done` case shows the Exchange exactly once after the refresh; an error or abort in the `final` segment keeps the recorded Exchange shown once, replaces the partial Final_Message with the full stored text after refresh, and shows the New_Seance_Button (8.14, 13.7, 13.11).
- Final_Message separation: `final` frames never produce a log row, the live row is not `streaming` during the `final` segment (8.13), the refresh for a closing Exchange is deferred until the `final` segment ends, and the Board keeps showing streamed `finalText` over refreshed props while the stream is active.
- Accessibility and motion: only the Board region has `aria-live="polite"`, the live row has `aria-busy="true"` while streaming and no live-region attribute (10.4); under Reduced_Motion_Preference the row has no blink/pulse classes and chunks render without delay for both segments (10.1, 10.2).
- Veil_Meter: numeric value and bar render for a representative value (9.6 example).
- Closing flow: `router.refresh()` invoked after an Exchange is recorded (8.5) and after the Veil_Meter should update (9.8); question input/submit disabled in `closing`/`closed`, enabled in `open` (13.9); New_Seance_Button appears once the Final_Message is fully displayed (13.10) and activating it posts the new-séance request (13.15) and navigates to `/` on success (13.17) or shows an error and stays enabled on failure (13.20).
- Concurrency: a targeted test starts two in-flight `/api/ask` requests against the same Session, drives the first to the closing Exchange, and asserts the second (already in flight) records no Exchange (13.13, edge case).
- Route Handler status codes: `200` + streaming body for a valid request (4.1); `400` for a long question sent directly to the handler; `401` for an unknown Session; `409` for a `closing`/`closed` Session; abort cancels the provider and records nothing (4.8); the provider is invoked with the expected arguments (4.2, wiring).
- `npm run typecheck` and `npm run lint` pass after implementation (11.4), verified as a CI step rather than a Vitest test.

**Cache Components checks** (example-based, build-level and source-scan checks; none of these is a property test, because they verify configuration and structure, not behavior over generated inputs):
- `next build` succeeds with no blocking route error or unexpected insight (11.5). This is the check that every cookie and store read sits inside a boundary. It is a CI step, not a Vitest test.
- The route table printed by `next build` shows `/` as prerendered, and the prerendered HTML for `/` contains the name, era and personality of all three Spirits (2.2). The `/seance` route shows a static shell containing `SeanceSkeleton` content and no Session-dependent text.
- `next.config.ts` test: the default export has `cacheComponents: true` and an explicit boolean `partialPrefetching`.
- Source-scan test over `app/**`: no file exports `dynamic`, `runtime`, `revalidate`, `fetchCache` or `experimental_ppr`.
- Catalog caching: a source-scan test asserts that `getSpirits` and `getSpirit` in `lib/spirits/cached-catalog.ts` are async, begin with the `"use cache"` directive, call `cacheLife("max")`, take no argument other than a `string`, and that the module imports nothing from `next/headers`, `lib/session/*`, and uses no `Date`, `Math.random` or `crypto`. A second scan asserts that no file containing a `"use cache"` directive imports `cookies`, `headers` or the Session_Store. A unit test checks that `getSpirits()` called in the Vitest environment is not used by the engine, provider or property tests (they import `catalog.ts`).
- Composition test: `app/seance/page.tsx` is synchronous. Calling its default export returns an element tree in which `SeanceSession` is a descendant of a `Suspense` element whose `fallback` is `SeanceSkeleton`, and `SpiritLog` is a descendant of a second `Suspense` element whose `fallback` is `ApparitionFallback` (8.2, 8.3). Another scan asserts that `SeanceSession` and `SpiritLog` call `cookies()` before any store method.
- Transition check (React behavior, not documented by Next.js): in `seance-client.test.tsx`, with `router.refresh` mocked to suspend a boundary inside a transition, neither `SeanceSkeleton` nor `ApparitionFallback` is rendered again once content was already revealed.
- Activity check: with `useRouter` mocked, changing `bfcacheId` resets the `SeanceClient` reducer state, while re-rendering with the same `bfcacheId` (as `router.refresh()` does) keeps the live row. The reader effect's cleanup calls `abort()`.
- Store import check: importing `lib/session/store.ts` starts no timer until the first `create()`, and the timer is unref'd.
