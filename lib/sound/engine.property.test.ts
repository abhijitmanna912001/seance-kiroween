import fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  CANCEL_RELEASE_MS,
  EVENT_SOUND_CAP as EXPORTED_EVENT_SOUND_CAP,
  SKIP_FADE_MS,
  VOICE_CAP as EXPORTED_VOICE_CAP,
  createSoundEngine,
} from "@/lib/sound/engine"
import {
  FakeAudioContext,
  FakeGain,
  asAudioContext,
} from "@/lib/sound/test-support/fake-audio"

// Caps from the requirements (9.4 and 5.8), not the engine's exports, so a
// changed constant cannot silently loosen the check.
const VOICE_CAP = 12
const EVENT_SOUND_CAP = 8

// A voice in its last 5 ms of release (an eviction tail) is not counted.
const TAIL_S = 0.005
const EPS = 1e-6

type ActionType =
  | "hesitation"
  | "slide"
  | "chime"
  | "wordTick"
  | "creak"
  | "heartbeatOn"
  | "heartbeatOff"
  | "skip"
  | "cancel"
  | "impact"

const EVENT_ACTIONS: ReadonlySet<ActionType> = new Set([
  "hesitation",
  "slide",
  "chime",
  "wordTick",
])

interface Action {
  type: ActionType
  ms: number
  advance: number
}

const actionArb: fc.Arbitrary<Action> = fc.record({
  type: fc.oneof(
    ...(
      [
        ["hesitation", 5],
        ["slide", 5],
        ["chime", 5],
        ["wordTick", 3],
        ["creak", 3],
        ["heartbeatOn", 1],
        ["heartbeatOff", 1],
        ["skip", 1],
        ["cancel", 1],
        ["impact", 1],
      ] as const
    ).map(([type, weight]) => ({
      weight,
      arbitrary: fc.constant<ActionType>(type),
    }))
  ),
  ms: fc.integer({ min: -5, max: 1300 }),
  advance: fc.oneof(
    { weight: 8, arbitrary: fc.constant(0) },
    { weight: 1, arbitrary: fc.integer({ min: 0, max: 300 }) }
  ),
})

const scenarioArb = fc.record({
  events: fc.array(actionArb, { minLength: 200, maxLength: 260 }),
  impactAt: fc.nat({ max: 199 }),
})

describe("engine voice lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("exports the caps from the requirements", () => {
    expect(EXPORTED_VOICE_CAP).toBe(VOICE_CAP)
    expect(EXPORTED_EVENT_SOUND_CAP).toBe(EVENT_SOUND_CAP)
  })

  // Feature: seance-sound-design, Property 7: Voice lifecycle and resource caps
  it("keeps caps, never drops the impact, releases on skip and cancel, and ends at the ambient baseline", () => {
    fc.assert(
      fc.property(scenarioArb, ({ events, impactAt }) => {
        vi.clearAllTimers()
        const ctx = new FakeAudioContext((ms) => vi.advanceTimersByTime(ms))
        const engine = createSoundEngine(asAudioContext(ctx))
        engine.setVeil(10)

        const master = ctx.created[0]
        const baseline = new Set(ctx.created)
        const baselineLive = ctx.liveNodes().length
        const seen = new Set<unknown>(baseline)
        const eventVoices = new Set<FakeGain>()
        let impactVoice: FakeGain | null = null
        let impactEnd = 0

        const envs = () =>
          ctx.created.filter(
            (n): n is FakeGain =>
              n instanceof FakeGain &&
              !baseline.has(n) &&
              n.outputs.has(master) &&
              !n.disconnected
          )
        const audible = (g: FakeGain) =>
          g.gain.lastEventTime() > ctx.currentTime + TAIL_S + EPS

        // Voices created by timers (queued creaks, heartbeat beats) while time
        // advanced are not caused by an action, so they must be absorbed
        // before the next action is attributed.
        const scan = () => {
          const fresh = ctx.created.filter(
            (n): n is FakeGain =>
              n instanceof FakeGain && !seen.has(n) && n.outputs.has(master)
          )
          for (const n of fresh) seen.add(n)
          return fresh
        }

        const script = events.map((e, i) =>
          i === impactAt ? { ...e, type: "impact" as const } : e
        )

        for (const action of script) {
          scan()
          const releaseSnapshot =
            action.type === "skip" || action.type === "cancel"
              ? [...eventVoices].filter((g) => !g.disconnected)
              : []

          switch (action.type) {
            case "hesitation":
              engine.playHesitation(action.ms)
              break
            case "slide":
              engine.playSlide(action.ms)
              break
            case "chime":
              engine.playChime(action.ms)
              break
            case "wordTick":
              engine.playWordTick()
              break
            case "creak":
              engine.playCreak()
              break
            case "heartbeatOn":
              engine.setHeartbeatActive(true)
              break
            case "heartbeatOff":
              engine.setHeartbeatActive(false)
              break
            case "skip":
              engine.releaseEventSounds("skip")
              break
            case "cancel":
              engine.releaseEventSounds("cancel")
              break
            case "impact":
              engine.playImpact()
              break
          }

          const fresh = scan()
          if (EVENT_ACTIONS.has(action.type)) {
            for (const n of fresh) eventVoices.add(n)
          }
          if (action.type === "impact" && impactVoice === null) {
            // The impact must be admitted even when the pool is full.
            expect(fresh).toHaveLength(1)
            impactVoice = fresh[0]
            impactEnd = impactVoice.gain.lastEventTime()
          }

          const check = () => {
            const live = envs().filter(audible)
            expect(live.length).toBeLessThanOrEqual(VOICE_CAP)
            expect(
              live.filter((g) => eventVoices.has(g)).length
            ).toBeLessThanOrEqual(EVENT_SOUND_CAP)
            if (impactVoice && ctx.currentTime < impactEnd - 0.1) {
              expect(impactVoice.disconnected).toBe(false)
              expect(impactVoice.gain.lastEventTime()).toBe(impactEnd)
            }
          }
          check()

          if (action.type === "skip" || action.type === "cancel") {
            const fade =
              action.type === "skip" ? SKIP_FADE_MS : CANCEL_RELEASE_MS
            // Release plus the fallback cleanup slack.
            ctx.advance(fade + 60)
            for (const g of releaseSnapshot) {
              expect(g.disconnected).toBe(true)
            }
          }
          if (action.advance > 0) ctx.advance(action.advance)
          check()
        }

        engine.setHeartbeatActive(false)
        // Whispers and wood creaks keep arriving at a thin veil; fade-out
        // stops the loop so the pool can drain.
        void engine.fadeOut()
        ctx.advance(12000)

        expect(ctx.liveNodes().length).toBe(baselineLive)
        expect(ctx.buffersCreated).toBe(2)
      }),
      { numRuns: 25 }
    )
  })
})
