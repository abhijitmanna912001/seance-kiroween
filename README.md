# Séance
 
A haunted spirit board that lives in your browser. Pick a spirit, ask a question, and watch the planchette glide across the board to spell one short word, and nothing more. The spirit does not explain itself. Every question you ask thins the veil. The tenth one closes the séance.
 
**Live:** https://seance-kiroween.fly.dev

**Demo video:** https://youtu.be/O8RSsLdAf9E

<table>
  <tr>
    <td><img src="docs/screenshots/desktop-veil-100.png" alt="Séance board at veil 100 on desktop"></td>
    <td><img src="docs/screenshots/desktop-after-questions.png" alt="Séance board after two questions on desktop: the log shows one word per question"></td>
    <td><img src="docs/screenshots/desktop-veil-20.png" alt="Séance board at veil 20 on desktop, with the glow, the meter and the newest word turning red"></td>
  </tr>
  <tr>
    <td align="center">Veil 100: the board waits</td>
    <td align="center">After two questions: one word each</td>
    <td align="center">Veil 20: the red grows as the veil thins</td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/mobile-veil-100.png" alt="Séance on a phone-sized screen" width="240">
  <img src="docs/screenshots/mobile-after-questions.png" alt="Séance on a phone after two questions: one word per question in the log" width="240">
</p>
 
Built for Kiroween 2026 (Costume Contest category) with Kiro's spec-driven workflow.
 
## What you can do
 
- **Choose a spirit.** Morwenna Ashgrove (Cornwall, 1693), Ambrose Vane (London, 1888) or Lucinda Voss (New Orleans, 1927). Each answers in a voice of her or his own.
- **Ask the board.** Every question gets one word, never a paragraph, and the answer fits what you asked. Questions about death get a dark list matched to the question word: who, why, how, when or where. Ask the spirit's name and it spells its own. "Is anyone there?" is always YES, "Can I leave?" is always NO, and other yes/no questions get YES or NO. Chat slang such as `u` and `ur` is understood. The planchette hesitates, glides and dwells on each letter, and the word then appears, large, in the Spirit Log with your question and the spirit's name.
- **Watch the veil.** It starts at 100 and drops by 10 per question. As it thins, the screen edges close in and deepen toward red, the board glow turns from violet to red and flickers faster, the veil meter reddens, and the room sounds change.
- **Say goodbye.** The tenth question closes the séance. The board spells GOODBYE, the veil falls, and a plain line next to the back link says the séance has ended.
- **Skip ahead.** Click the board, press Escape, or use the Skip button to jump to the end of the answer.
- **Turn sound on.** It is off by default. Open the speaker toggle for a beating drone, whispers, wood creaks, a scraping planchette, chimes, a heartbeat, a riser and a low impact on each answer, and a tape stop and one toll at GOODBYE, all synthesised in the browser with Web Audio. They get more frequent and more dissonant as the veil thins. There are no audio files.
 
No account and no API key. The answers come from local, deterministic code, not from a language model at runtime.
 
## Run it locally
 
```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 56 test files, 623 tests
npm run typecheck
npm run lint
npm run build
```
 
Node 22 is what the Docker image uses.
 
## How it works
 
- **Routes.** `/` is the spirit picker. Choosing one calls `POST /api/session` and opens `/seance`. Questions go to `POST /api/ask`.
- **Streaming.** `/api/ask` answers with newline-delimited JSON frames: `board` (the short spelled answer), then `chunk` frames, then `done`. A closing question adds a second `board` frame for GOODBYE after `done`. The client ignores the `chunk` frames (see the honest notes).
- **Board logic.** `lib/board` holds the pure parts: answer selection (a stable hash of spirit, question and exchange count), the timing model and the sequence builder. A turn scope handles skip and cancel cleanly.
- **Sound.** `lib/sound` maps board and veil events to sounds; the engine owns the Web Audio nodes (master gain capped at 0.3, a limiter, a generated reverb, stick-slip scrape, stereo pan that follows the planchette, and "dead air" ducking during hesitations). The dread layers are driven by one number, 0 at veil 100 and 1 at veil 0, and every tuning constant for them sits in one block (`lib/sound/dread-tuning.ts`): a drone of two detuned oscillators plus a minor second, whisper bursts (formant-filtered noise panned left and right), a riser while the planchette travels that ends in a low impact and a short duck, an occasional wood creak, and at GOODBYE the drone falls in pitch like a tape stop before a single toll. Random events keep minimum gaps and no peak goes above 0.6 before the 0.3 master gain.
- **Atmosphere.** `lib/atmosphere` maps the veil to one vignette and one flicker, driven by CSS custom properties. No per-frame React state.
- **Sessions** live in server memory (up to 50 exchanges, one hour idle expiry). A redeploy clears them.
 
Stack: Next.js 16 with Cache Components, React 19, Tailwind v4, shadcn/ui on Base UI, Phosphor icons, `motion`, Vitest with fast-check.
 
## Accessibility
 
- Reduced motion turns off the flicker and the glide.
- The answer, and the closing line, are announced through a live region. The visible "The board spelled" label is gone; the word is read as a word, with a hidden prefix, not letter by letter.
- Contrast pairings are checked by tests, including the label nearest the vignette.
- The flicker stays under three brightness changes per second.
- Sound is opt-in and remembered per browser.
 
## Built with Kiro
 
The project is organised around five specs in `.kiro/specs/`, each with `requirements.md`, `design.md` and `tasks.md` (several thousand lines in total):
 
| Spec | What it covers |
| --- | --- |
| `seance-haunted-app` | The app, the spirits, sessions, the stream and the veil |
| `ouija-board-behavior` | The board answer flow, timing, skip and the closing |
| `seance-sound-design` | The Web Audio engine, voices, atmosphere, caps and limits |
| `haunting-atmosphere` | The veil-driven vignette and flicker |
| `spirit-voices` | Answer categories, the one-word board, the dark ember theme |
 
Five steering files in `.kiro/steering/` (`product`, `tech`, `structure`, `motion`, `seance-conventions`) carry the project's rules: Cache Components, the React Compiler rules (no `useMemo` or `useCallback`, no refs read in render), the motion budget and the testing conventions. They were rewritten late in the project to match the code, after an audit found day-one text that was no longer true.
 
### How the specs changed the code
 
- **Property tests found real bugs.** `do` and `do'` produced different board answers until the question was normalised first. A spirit id like `constructor` crashed answer selection until the lookup used `Object.hasOwn`. A one-word reply under reduced motion revealed over the wrong interval. A pan helper returned the wrong value for infinities.
- **Tests that read the real CSS.** The flicker's keyframes and the reduced-motion rules are parsed and checked, so a change that breaks the three-per-second limit or the contrast floor fails the suite. The existing page already broke that limit, and the spec found it.
- **Manual mutation checks.** After each batch Kiro ran scripted mutations of the source (reversed direction, removed clamps, dropped `aria-hidden`, lowered z-indexes). Survivors were treated as test gaps and closed. No mutation tool is installed, so these were hand-rolled scripts, not a framework.
- **A UI bug found by measuring it.** At a thin veil a lighter rectangle with hard edges showed behind the page. The Playwright MCP server measured it in a real browser: the vignette layer was scaled down to about 1150 by 720 px on a 1440 by 900 screen, smaller than the viewport, so nothing was drawn outside it. The fix, made under `spirit-voices`, keeps the layer at full viewport size and tightens the vignette through its gradient radius. Screenshot sampling confirmed the edges stay flat.
- **Specs corrected themselves.** Design text was fixed when measurement disagreed with it, for example the nearest label to the board edge and the period ratio for the flicker.
 
### Honest notes
 
- The first version of the board was built interactively before `ouija-board-behavior` existed; that spec then replaced its behaviour.
- **The paragraph path is kept but unused.** The spirit's poetic reply no longer shows anywhere. The code that rendered it (the `PoeticReveal` reveal, the `lib/board/reveal*.ts` schedule and its timing constants) is kept in the repo and tested, but no component uses it. The server still streams `chunk` frames for the reply and the farewell, and the client drops them. Removing all of it, protocol included, is a separate change.
- **The word tick no longer plays.** The optional quiet tick per revealed word was fired by that reveal. The sound engine can still play it (`playWordTick`), but nothing asks it to. Every other sound is unchanged, including the "dead air" duck during hesitations.
- **Sound structure, caps and cleanup are test-verified, not taste.** The constants in `DREAD_TUNING` were starting values chosen by reasoning; the author then listened to a full session from veil 100 to GOODBYE and kept them unchanged. The nice-to-have layers (heartbeat, knocks, breath) were not built.
- The React Compiler is not enabled in `next.config.ts`. The code follows its rules and ESLint enforces them.
- I tried a save hook that runs the typecheck and related tests, but Kiro did not trigger it, so the repo has no hooks.
- **MCP: one server, used for QA only.** The Playwright MCP server took the screenshots in this README and measured the vignette bug above (element boxes, computed styles and pixel sampling at 1440 by 900 and 1280 by 800). It is not part of the app and nothing in the repo depends on it.
- There are no custom agents, no powers, and no use of the Kiro CLI, web app or Crew.
 
## Deploy
 
Docker image on Fly.io, one always-on machine (`fly.toml`, app `seance-kiroween`). One machine matters because sessions are held in memory.
 
```bash
fly deploy
```
 
## License
 
See `LICENSE`.
 