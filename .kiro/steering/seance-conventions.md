---
inclusion: always
---

# Séance conventions

Séance is a haunted Next.js app where the user summons a spirit and talks to it. Answers spell out on a ouija board and replies stream in. Hackathon category: Costume Contest, so UI polish and haunting design are judged. See `product.md` for the flow and `.kiro/specs/` for the requirements.

## Stack rules
- Next.js App Router, TypeScript strict. Write code to the React Compiler rules: no `useMemo`, `useCallback` or `React.memo`, no refs read or written in render, no state set in render. The compiler is not enabled, but `npm run lint` enforces these rules as errors.
- UI comes from shadcn components in `components/ui` (Base UI variant). Compose them, do not fork them.
- Use theme tokens from `app/globals.css` only. Never hard-code hex or color functions outside the token definitions. Dark theme only. Use `--ember` for red accents (not text) and `--destructive` for error text.
- Fonts: Playfair Display for headings, JetBrains Mono for body. Icons: Phosphor.
- Server Components by default. Add `"use client"` only for interactivity.

## Streaming and Suspense
- Every async section sits in its own Suspense boundary with a themed fallback, never a generic spinner: `SeanceSkeleton` for the page, `ApparitionFallback` for the Spirit Log.
- `POST /api/ask` returns a `ReadableStream` of NDJSON frames (`board`, `chunk`, `done`; see `product.md`). Encode and decode only through `lib/stream/frames.ts`. The client decodes with `decodeFrames`, uses the `board` and `done` frames, and ignores `chunk` frames (the paragraph is not shown). The route stops on abort, and an abort during the closing segment still closes the session.
- One `TurnScope` (`lib/board/turn-scope.ts`) per question owns every timer and the abort signal. Use `scope.setTimeout`, never a bare timer. `skip()` finishes the board sequence at once. `cancel()` stops everything.
- Cache Components is enabled (`cacheComponents` in `next.config.ts`). Static content such as the spirit catalog uses `"use cache"` (`lib/spirits/cached-catalog.ts`). Anything that reads cookies, the session store, time or randomness must sit inside a Suspense boundary (`SeanceSession` calls `connection()` and reads the cookie).
- Cache Components keeps hidden routes alive, so client state survives a round trip (for example `/seance` and back to `/`). Client components with one-shot state, such as the spirit picker's pending flag, are keyed on `useRouter().bfcacheId` so a Link or `router.push` navigation remounts them. Browser back/forward keeps the same id and restores state. `SeanceStateBoundary` does the same for the seance subtree.

## Spirit engine
- `SpiritProvider` (`lib/provider/types.ts`) has `reply` and `closing`, both returning `AsyncIterable<string>`. Route handlers depend only on the interface.
- The only provider is `ScriptedSpiritProvider`: deterministic, no network. An LLM provider is a future extension and does not exist yet. If one is added, enable it only through an env var.
- The app must run fully with zero environment variables. Never commit secrets.

## Sound
- Synthesized with Web Audio in `lib/sound/engine.ts`. No audio files, no dependencies. Off by default. No `AudioContext` before a user gesture, and the engine module loads lazily with `import()`.
- Mappings are pure (`lib/sound/mapping.ts`). Board events reach the engine through refs and effects in `useSoundEngineEvents`, never through component state.
- `SoundProvider` reads no `localStorage`, `window` or `AudioContext` during render, so `app/layout.tsx` stays a Server Component.

## Haunting atmosphere
- Veil-driven visuals come from `lib/atmosphere/mapping.ts` and the `--haunt-*` custom properties. Details and limits are in `motion.md`. One vignette, one flicker. Controls (question input, Ask, Skip) paint above the vignette.

## Quality
- Respect `prefers-reduced-motion`. Keep AA contrast. Everything keyboard usable.
- Tests: Vitest and fast-check. Pure code (spirit engine, answer selection, chunking, frames, board timing, sound and atmosphere mappings) gets property tests. Property tests state expected values as literals. Tests that guard CSS or component wiring get mutation checks. Details in `tech.md`.
- Before reporting done: `npm run typecheck`, `npm run lint`, `npm run build` and `npm test` all pass.
