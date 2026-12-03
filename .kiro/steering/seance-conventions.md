---
inclusion: always
---

# Séance conventions

Séance is a haunted Next.js app where the user summons a spirit and talks to it.
Replies stream in like a ouija board. Hackathon category: Costume Contest, so
UI polish and haunting design are judged.

## Stack rules
- Next.js App Router, TypeScript strict, React Compiler on. Do not add
  useMemo, useCallback or React.memo unless a measured problem needs them.
- UI comes from shadcn components in components/ui (Base UI variant). Compose
  them, do not fork them.
- Use theme tokens from globals.css only. Never hard-code hex colors.
  Dark theme only.
- Fonts: Playfair Display for headings, JetBrains Mono for body.
  Icons: Phosphor.
- Server Components by default. Add "use client" only for interactivity.

## Streaming and Suspense
- Every async section sits in its own Suspense boundary with a themed
  "apparition" fallback, never a generic spinner.
- Replies stream from a route handler returning a ReadableStream, and the
  client renders chunks as they arrive.
- Cache Components is enabled (cacheComponents in next.config.ts). Static
  content such as the spirit catalog uses "use cache". Anything that reads
  cookies, the session store, time or randomness must sit inside a Suspense
  boundary.
- Cache Components keeps hidden routes alive, so client state survives a
  round trip (for example /seance and back to /). Client components with
  one-shot state, such as the spirit picker's pending flag, are keyed on
  `useRouter().bfcacheId` so a Link or router.push navigation remounts them.
  Browser back/forward keeps the same id and restores state.

## Spirit engine
- Define a SpiritProvider interface that returns an async stream of text.
- The default provider is a deterministic scripted engine with no network.
- An LLM provider is optional and enabled only when an env var is set.
- The app must run fully with zero environment variables. Never commit secrets.

## Quality
- Respect prefers-reduced-motion. Keep AA contrast. Everything keyboard usable.
- Use Vitest, and fast-check property tests for the spirit engine and
  stream chunking.