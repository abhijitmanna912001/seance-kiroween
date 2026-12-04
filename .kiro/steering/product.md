# Product

Séance (`seance-kiroween`, v0.0.1, private) is a haunted Next.js app for the Kiroween hackathon (Costume Contest: UI polish and haunting design are judged). A visitor summons one of three spirits and asks questions on a ouija board. The app runs fully offline with zero environment variables.

## Flow

1. `/` (Veil screen): pick a spirit (`SpiritPicker`). `POST /api/session` creates the session and sets the cookie, then the app navigates to `/seance`.
2. `/seance`: the board, the veil meter, the question form (max 280 characters), the Spirit Log and a sound toggle.
3. Each question gets a short **board answer** and a **poetic reply**. The planchette spells the board answer slowly (hesitation, then a glide and dwell per letter, 8 s at most). The poetic reply then fades in word by word, paced by the client. The exchange is stored and shown in the Spirit Log (newest first, 50 kept).
4. Every question thins the veil. When it reaches 0 the session closes: the reply, then a GOODBYE on the board, then the spirit's final message. "Begin a new séance" removes the session and returns to `/`. The spirit is not carried over.

## Spirits (`lib/spirits/catalog.ts`)

- Morwenna Ashgrove, Cornwall 1693 (accent `primary`).
- Ambrose Vane, London 1888 (accent `destructive`).
- Lucinda Voss, New Orleans 1927 (accent `chart-3`).

Each has scripted replies by category (love, death, future, generic) and a `finalMessage`. Board answers are YES or NO for yes/no questions, one or two short words in the spirit's voice by category (warning, place, time, person, generic; `lib/board/answer-lists.ts`), and GOODBYE when closing. Selection is deterministic (FNV-1a hash), so the same input gives the same answer.

## Stream protocol (`POST /api/ask`)

The response is NDJSON, one JSON frame per line (`lib/stream/frames.ts`, `Content-Type: text/plain`):

- `{"type":"board","answer":"YES"}` comes first.
- `{"type":"chunk","segment":"reply"|"final","chunk":"x"}`: one Unicode code point per frame, about 35 ms apart.
- `{"type":"done","segment":"reply","exchangeId","veilThickness","closing"}` ends the reply.
- When `closing` is true, a second `board` frame (GOODBYE) and `final` chunk frames follow, then the stream ends.

Errors are JSON with a status: 401 unknown session, 409 closing or closed, 400 bad question, 500 unknown spirit.

## Veil

Veil thickness is `max(0, 100 - 10 * exchangeCount)`, so the tenth question closes the session. The meter turns red at 30 or less. The veil also drives the fog, the vignette, the board-glow flicker and the glitch effect (see `motion.md`).

## Sessions

Server memory only (`lib/session/store.ts`): no database or accounts, 1 hour idle expiry. The cookie is set only in route handlers. The target is one long-lived Node host (Docker standalone build, `fly.toml`).

## Sound

Optional and off by default. All sound is synthesized with the Web Audio API in `lib/sound/engine.ts`. There are no audio files (`public/` is empty). The preference is stored in `localStorage` (`seance:sound`). Audio starts only after a user gesture, and the engine module loads lazily. The drone and wind follow the veil, creaks play at 50 and 20, a heartbeat starts at 20 or less, and a swell plays at closing.

## Theme and type

Dark only (`next-themes` is forced to `dark`; there is no theme toggle). Fonts: JetBrains Mono (body, default), Playfair Display (headings), Geist (`--font-sans`).

## Specs (`.kiro/specs/`)

`seance-haunted-app` (screens, sessions, streaming), `ouija-board-behavior` (board answers, planchette timing, poetic reveal), `seance-sound-design` (Web Audio soundscape), `haunting-atmosphere` (veil-driven vignette and glow flicker).
