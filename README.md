# Séance
 
A haunted spirit board that lives in your browser. Pick a spirit, ask a question, and watch the planchette glide across the board to spell a short answer. Then the spirit speaks, word by word, in a poetic reply. Every question you ask thins the veil. The tenth one closes the séance.
 
**Live:** https://seance-kiroween.fly.dev

<table>
  <tr>
    <td><img src="docs/screenshots/desktop-veil-100.png" alt="Séance board at veil 100 on desktop"></td>
    <td><img src="docs/screenshots/desktop-after-questions.png" alt="Séance board after two questions on desktop"></td>
  </tr>
  <tr>
    <td align="center">Veil 100: the board waits</td>
    <td align="center">After two questions: the answer is spelled</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/mobile-veil-100.png" alt="Séance on a phone-sized screen" width="240">
  <img src="docs/screenshots/mobile-after-questions.png" alt="Séance on a phone after two questions" width="240">
</p>
 
Built for Kiroween 2026 (Costume Contest category) with Kiro's spec-driven workflow.
 
## What you can do
 
- **Choose a spirit.** Morwenna Ashgrove (Cornwall, 1693), Ambrose Vane (London, 1888) or Lucinda Voss (New Orleans, 1927). Each has her or his own voice and replies.
- **Ask the board.** Yes/no questions get YES or NO. Other questions get one or two words, chosen by what you asked (a warning, a place, a time, a person). The planchette hesitates, glides and dwells on each letter before the reply appears.
- **Watch the veil.** It starts at 100 and drops by 10 per question. As it thins, the page darkens at the edges, the board glow flickers faster, and the room sounds change.
- **Say goodbye.** The tenth question closes the séance. The board spells GOODBYE and the veil falls.
- **Skip ahead.** Click the board, press Escape, or use the Skip button to jump to the end of the answer.
- **Turn sound on.** It is off by default. Open the speaker toggle for a drone, creaks, a scraping planchette, chimes and a heartbeat, all synthesised in the browser with Web Audio. There are no audio files.
 
No account and no API key. The replies come from a local, deterministic spirit engine, not from a language model at runtime.
 
## Run it locally
 
```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 46 test files, 328 tests
npm run typecheck
npm run lint
npm run build
```
 
Node 22 is what the Docker image uses.
 
## How it works
 
- **Routes.** `/` is the spirit picker. Choosing one calls `POST /api/session` and opens `/seance`. Questions go to `POST /api/ask`.
- **Streaming.** `/api/ask` answers with newline-delimited JSON frames: `board` (the short spelled answer), then `chunk` frames (the poetic reply), then `done`. A closing question adds a second `board` frame for GOODBYE after `done`.
- **Board logic.** `lib/board` holds the pure parts: answer selection (a stable hash of spirit, question and exchange count), the timing model, the sequence builder and the reveal schedule. A turn scope handles skip and cancel cleanly.
- **Sound.** `lib/sound` maps board and veil events to sounds; the engine owns the Web Audio nodes (master gain capped at 0.3, a limiter, a generated reverb, stick-slip scrape, stereo pan that follows the planchette, and "dead air" ducking during hesitations).
- **Atmosphere.** `lib/atmosphere` maps the veil to one vignette and one flicker, driven by CSS custom properties. No per-frame React state.
- **Sessions** live in server memory (up to 50 exchanges, one hour idle expiry). A redeploy clears them.
 
Stack: Next.js 16 with Cache Components, React 19, Tailwind v4, shadcn/ui on Base UI, Phosphor icons, `motion`, Vitest with fast-check.
 
## Accessibility
 
- Reduced motion turns off the flicker and glide and shortens the reveal.
- The answer is announced through a live region.
- Contrast pairings are checked by tests, including the label nearest the vignette.
- The flicker stays under three brightness changes per second.
- Sound is opt-in and remembered per browser.
 
## Built with Kiro
 
The project is organised around four specs in `.kiro/specs/`, each with `requirements.md`, `design.md` and `tasks.md` (about 5,400 lines in total):
 
| Spec | What it covers |
| --- | --- |
| `seance-haunted-app` | The app, the spirits, sessions, the stream and the veil |
| `ouija-board-behavior` | The board answer flow, timing, skip and the closing |
| `seance-sound-design` | The Web Audio engine, voices, atmosphere, caps and limits |
| `haunting-atmosphere` | The veil-driven vignette and flicker |
 
Five steering files in `.kiro/steering/` (`product`, `tech`, `structure`, `motion`, `seance-conventions`) carry the project's rules: Cache Components, the React Compiler rules (no `useMemo` or `useCallback`, no refs read in render), the motion budget and the testing conventions. They were rewritten late in the project to match the code, after an audit found day-one text that was no longer true.
 
### How the specs changed the code
 
- **Property tests found real bugs.** `do` and `do'` produced different board answers until the question was normalised first. A spirit id like `constructor` crashed answer selection until the lookup used `Object.hasOwn`. A one-word reply under reduced motion revealed over the wrong interval. A pan helper returned the wrong value for infinities.
- **Tests that read the real CSS.** The flicker's keyframes and the reduced-motion rules are parsed and checked, so a change that breaks the three-per-second limit or the contrast floor fails the suite. The existing page already broke that limit, and the spec found it.
- **Manual mutation checks.** After each batch Kiro ran scripted mutations of the source (reversed direction, removed clamps, dropped `aria-hidden`, lowered z-indexes). Survivors were treated as test gaps and closed. No mutation tool is installed, so these were hand-rolled scripts, not a framework.
- **Specs corrected themselves.** Design text was fixed when measurement disagreed with it, for example the nearest label to the board edge and the period ratio for the flicker.
 
### Honest notes
 
- The first version of the board was built interactively before `ouija-board-behavior` existed; that spec then replaced its behaviour.
- The React Compiler is not enabled in `next.config.ts`. The code follows its rules and ESLint enforces them.
- I tried a save hook that runs the typecheck and related tests, but Kiro did not trigger it, so the repo has no hooks. No MCP servers are used.
 
## Deploy
 
Docker image on Fly.io, one always-on machine (`fly.toml`, app `seance-kiroween`). One machine matters because sessions are held in memory.
 
```bash
fly deploy
```
 
## License
 
See `LICENSE`.
 