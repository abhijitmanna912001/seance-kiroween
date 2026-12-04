# Structure

```
app/
  layout.tsx            Fonts, dark ThemeProvider, SoundProvider (Server Component)
  page.tsx              Veil screen: spirit picker (reads the cached catalog)
  seance/page.tsx       Seance screen: Suspense around SeanceSession
  api/ask/route.ts      POST: NDJSON stream (board, chunk, done frames)
  api/session/route.ts  POST: create a session, or end a closed one ("new")
  error.tsx, not-found.tsx, icon.svg
  globals.css           Tailwind, theme tokens, keyframes, haunting CSS (not Prettier-formatted)
components/
  seance/               Board, OuijaBoard, SeanceClient (stream + TurnScope + turn progress),
                        SeanceHeader, SeanceStatusLine (the plain farewell line), ExchangeCard (the word),
                        SeanceAtmosphere (fog + vignette), SpiritLog, QuestionForm, VeilMeter, ...
  sound/                SoundProvider, SoundToggle, useSoundEngineEvents
  veil-screen/          SpiritPicker, VeilAtmosphere
  ui/                   shadcn primitives: button, input
  theme-provider.tsx    next-themes wrapper
lib/
  atmosphere/           mapping.ts: veil -> intensity -> vignette and glow levels (pure).
                        css-test-helpers.ts, color-test-helpers.ts: test-only
  board/                answer, answer-lists, question-intent (death topic, intent), sequence, driver, timing, layout, reveal,
                        reveal-schedule (both kept, unused), turn-scope, turn-progress, farewell,
                        atmosphere (fog, glitch levels)
  provider/             SpiritProvider interface, ScriptedSpiritProvider
  session/              store (in memory), types, cookie, initial-state
  sound/                mapping.ts (pure, incl. dreadFromVeil), dread-tuning.ts (DREAD_TUNING),
                        dread-schedule.ts (pure planners), engine.ts (Web Audio), test-support/fake-audio.ts
  spirits/              catalog, engine (reply selection, veil), cached-catalog ("use cache")
  stream/               frames (NDJSON codec), chunker, pacing, live-exchange (reducer)
  utils.ts              re-exports cn
hooks/                  Empty (.gitkeep). The sound hook lives in components/sound.
public/                 Empty. There are no audio or image assets.
.kiro/steering/         Steering docs
.kiro/specs/            Four feature specs, each with requirements, design and tasks
```

## Conventions
- Aliases (from `components.json`): `@/components`, `@/components/ui`, `@/lib`, `@/hooks`, `@/lib/utils`.
- Add shadcn components with the CLI rather than hand-writing them. Edit generated files in `components/ui` sparingly.
- Put app-specific components in `components/` (feature folders), not `components/ui/`.
- Pure logic goes in `lib/<area>/` with no React or DOM imports, so it can be property tested. Components stay thin.
- Components are Server Components by default. Add `"use client"` only for state, effects, browser APIs or context.
- Routes live under `app/`. Only route handlers set or clear the session cookie.
- Tests sit next to their code. Test-only helpers live beside them (`test-support/`, `*-test-helpers.ts`).
- Config files at root: `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `tsconfig.json`, `vitest.config.mts`, `.prettierrc`.
- Don't edit `.next/` or `node_modules/`.
