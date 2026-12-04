# Product

Séance (`seance-kiroween`, v0.0.1, private) is a haunted Next.js app for the Kiroween hackathon (Costume Contest: UI polish and haunting design are judged). A visitor summons one of three spirits and asks questions on a ouija board. The app runs fully offline with zero environment variables.

## Flow

1. `/` (Veil screen): pick a spirit (`SpiritPicker`). `POST /api/session` creates the session and sets the cookie, then the app navigates to `/seance`.
2. `/seance`: the board, the veil meter, the question form (max 280 characters), the Spirit Log and a sound toggle.
3. Each question gets one **board answer**, a word. The planchette spells it slowly (hesitation, then a glide and dwell per letter, 8 s at most). There is no explanation: the spirit's paragraph is not shown anywhere. The exchange is stored and shown in the Spirit Log (newest first, 50 kept) as the question, the spirit's name and the word, large. The word stays hidden in the log until the planchette finishes. The visible "The board spelled:" label is gone. The live region still announces `The board spelled: <ANSWER>`.
4. Every question thins the veil. When it reaches 0 the session closes: the reply's word, then a GOODBYE on the board, then a plain line next to the back link, `The séance has ended.` (also announced in the live region; shown at once on a reload of an ended session). "Begin a new séance" removes the session and returns to `/`. The spirit is not carried over.

## Spirits (`lib/spirits/catalog.ts`)

- Morwenna Ashgrove, Cornwall 1693 (accent `primary`).
- Ambrose Vane, London 1888 (accent `destructive`).
- Lucinda Voss, New Orleans 1927 (accent `chart-3`).

Each has scripted replies by category (love, death, future, generic) and a `finalMessage`. These are still generated, stored and streamed, but the UI does not show them. Board answers: chat slang is normalized first (`u`, `ur`, `r`, `wat`, `y`). A death question (a token such as kill, die, dead, slain, hurt, harm, murder*, drown*, or the phrase `end me`) is tested first and is answered by its question word: why gives `death-why`, who `death-who`, how `death-how`, when `death-when`, where `death-where`; what or no question word gives `harm` (`lib/board/question-intent.ts`). Then, first match wins: presence, escape, own-name, nature ("what are you", "are you human"), want ("what do you want"), why, how, stay, warning, place, time, person, generic (`lib/board/answer.ts`). A yes/no question gets YES or NO, with this precedence: a death topic and presence are always YES, escape is always NO, "are you human" and similar are NO, a dark word (evil, demon, devil, hell, hate, dead, ghost) gives YES, a kind word (safe, friend, kind, good, love) gives NO, everything else follows the hash. Other questions get one or two short words from the spirit's list for the category (`lib/board/answer-lists.ts`, 19 categories, 8+ entries each, 12+ for the menacing `generic` list that addresses the asker), the spirit's own first name for a name question, and GOODBYE when closing. Selection is deterministic (FNV-1a hash), so the same input gives the same answer.

## Stream protocol (`POST /api/ask`)

The response is NDJSON, one JSON frame per line (`lib/stream/frames.ts`, `Content-Type: text/plain`):

- `{"type":"board","answer":"YES"}` comes first.
- `{"type":"chunk","segment":"reply"|"final","chunk":"x"}`: one Unicode code point per frame, about 35 ms apart. The server still sends these, and the client ignores them (the paragraph is not shown).
- `{"type":"done","segment":"reply","exchangeId","veilThickness","closing"}` ends the reply.
- When `closing` is true, a second `board` frame (GOODBYE) and `final` chunk frames follow, then the stream ends.

Errors are JSON with a status: 401 unknown session, 409 closing or closed, 400 bad question, 500 unknown spirit.

## Veil

Veil thickness is `max(0, 100 - 10 * exchangeCount)`, so the tenth question closes the session. The meter turns red at 30 or less. The veil also drives the fog, the vignette, the board-glow flicker and the glitch effect (see `motion.md`).

## Sessions

Server memory only (`lib/session/store.ts`): no database or accounts, 1 hour idle expiry. The cookie is set only in route handlers. The target is one long-lived Node host (Docker standalone build, `fly.toml`).

## Sound

Optional and off by default. All sound is synthesized with the Web Audio API in `lib/sound/engine.ts`. There are no audio files (`public/` is empty). The preference is stored in `localStorage` (`seance:sound`). Audio starts only after a user gesture, and the engine module loads lazily. Dread (0 at veil 100, 1 at veil 0; `lib/sound/mapping.ts`) drives the layers, and every tuning constant is in one block, `DREAD_TUNING` (`lib/sound/dread-tuning.ts`). The drone is two detuned triangle oscillators around 55 Hz that beat faster as the veil thins, plus a minor second that fades in from veil 75; the wind follows the veil. Whispers (formant-filtered noise, panned up to 0.9 to either side) start below veil 90 and a wood creak below veil 85, both more often as the veil thins (`lib/sound/dread-schedule.ts` plans them, with minimum gaps). Each answer starts a riser while the planchette travels, then a low impact when the word lands, then a 600 ms duck of the ambient layer. Creaks also play when the veil crosses 50 and 20, and a heartbeat starts at 20 or less. At GOODBYE the drone falls in pitch and fades like a tape stop (2.5 s), then one low toll plays; there is no closing swell. The tests check structure, caps (no peak above 0.6, master 0.3, attacks of 5 ms or more) and disposal. They do not check how it sounds.

## Theme and type

Dark only (`next-themes` is forced to `dark`; there is no theme toggle). Near-black page (`--background` about L 0.09), cards only a step above it, subtle borders, a violet `--primary` that is dark and desaturated, and a deep red `--ember` accent for the glow tint, the vignette shade, the veil meter and the newest board word's border. The red grows as the veil thins. Ambient glows sit inside the screen, away from its edges, so the edges stay flat and dark. Fonts: JetBrains Mono (body, default), Playfair Display (headings), Geist (`--font-sans`).

## Specs (`.kiro/specs/`)

`seance-haunted-app` (screens, sessions, streaming), `ouija-board-behavior` (board answers, planchette timing; its poetic-reveal parts are superseded), `seance-sound-design` (Web Audio soundscape), `haunting-atmosphere` (veil-driven vignette and glow flicker), `spirit-voices` (answers that fit the question, one word and no paragraph, a darker theme).
