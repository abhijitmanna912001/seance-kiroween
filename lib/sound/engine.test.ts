import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  BOARD_FADE_MS,
  DWELL_MS,
  GLIDE_MS,
  HESITATION_MAX_MS,
} from "@/lib/board/timing"
import {
  CANCEL_RELEASE_MS,
  SKIP_FADE_MS,
  WORD_TICK_MIN_GAP_MS,
  createSoundEngine,
} from "@/lib/sound/engine"
import { FADE_TIME_MS, MASTER_GAIN_CAP } from "@/lib/sound/mapping"
import {
  FakeAudioContext,
  FakeBufferSource,
  FakeGain,
  FakeOscillator,
  asAudioContext,
} from "@/lib/sound/test-support/fake-audio"

function setup() {
  const ctx = new FakeAudioContext((ms) => vi.advanceTimersByTime(ms))
  const engine = createSoundEngine(asAudioContext(ctx))
  const master = ctx.created[0] as FakeGain
  const baseline = new Set(ctx.created)
  // Gains created by ambient setup: master, drone gain, wind gain.
  const [droneGain, windGain] = ctx.created.filter(
    (n): n is FakeGain => n instanceof FakeGain && n !== master
  )
  /** Voice envelopes: gains routed straight to the master, not baseline. */
  const voices = () =>
    ctx.created.filter(
      (n): n is FakeGain =>
        n instanceof FakeGain &&
        !baseline.has(n) &&
        n.outputs.has(master) &&
        !n.disconnected
    )
  const allVoices = () =>
    ctx.created.filter(
      (n): n is FakeGain =>
        n instanceof FakeGain && !baseline.has(n) && n.outputs.has(master)
    )
  /** Runs `fn` and returns the voice envelopes it created. */
  const newVoices = (fn: () => void) => {
    const before = new Set(allVoices())
    fn()
    return allVoices().filter((g) => !before.has(g))
  }
  const lengthMs = (g: FakeGain) =>
    Math.round((g.gain.lastEventTime() - g.createdAt) * 1000)
  return {
    ctx,
    engine,
    master,
    droneGain,
    windGain,
    voices,
    newVoices,
    lengthMs,
  }
}

describe("sound engine", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("orders peak gains: word tick < chime < slide and hesitation", () => {
    const t = setup()
    const [tick] = t.newVoices(() => t.engine.playWordTick())
    const [chime] = t.newVoices(() => t.engine.playChime(300))
    const [slide] = t.newVoices(() => t.engine.playSlide(300))
    const [hesitation] = t.newVoices(() => t.engine.playHesitation(300))
    expect(tick.gain.peak()).toBeLessThan(chime.gain.peak())
    expect(chime.gain.peak()).toBeLessThan(slide.gain.peak())
    expect(chime.gain.peak()).toBeLessThan(hesitation.gain.peak())
  })

  it("makes hesitation, slide and chime lengths follow durationMs with clamps", () => {
    const t = setup()
    const len = (fn: () => void) => t.lengthMs(t.newVoices(fn)[0])
    expect(len(() => t.engine.playHesitation(800))).toBe(800)
    expect(len(() => t.engine.playHesitation(5000))).toBe(HESITATION_MAX_MS)
    expect(len(() => t.engine.playSlide(500))).toBe(500)
    expect(len(() => t.engine.playSlide(5000))).toBe(GLIDE_MS)
    expect(len(() => t.engine.playChime(400))).toBe(400)
    expect(len(() => t.engine.playChime(5))).toBe(20)
    expect(len(() => t.engine.playChime(5000))).toBe(DWELL_MS)
    expect(len(() => t.engine.playChime())).toBe(DWELL_MS)
  })

  it("keeps the word tick at 60 ms or less", () => {
    const t = setup()
    const [tick] = t.newVoices(() => t.engine.playWordTick())
    expect(t.lengthMs(tick)).toBeLessThanOrEqual(60)
  })

  it("plays no slide or hesitation for a duration of 0 or less", () => {
    const t = setup()
    const made = t.newVoices(() => {
      t.engine.playSlide(0)
      t.engine.playSlide(-10)
      t.engine.playSlide(Number.NaN)
      t.engine.playHesitation(0)
      t.engine.playHesitation(-1)
    })
    expect(made).toHaveLength(0)
  })

  it("drops a word tick inside WORD_TICK_MIN_GAP_MS and allows one after", () => {
    const t = setup()
    expect(t.newVoices(() => t.engine.playWordTick())).toHaveLength(1)
    t.ctx.advance(WORD_TICK_MIN_GAP_MS - 10)
    expect(t.newVoices(() => t.engine.playWordTick())).toHaveLength(0)
    t.ctx.advance(10)
    expect(t.newVoices(() => t.engine.playWordTick())).toHaveLength(1)
  })

  it("admits at most 8 Event_Sounds at once", () => {
    const t = setup()
    for (let i = 0; i < 9; i++) t.engine.playChime(700)
    expect(t.voices()).toHaveLength(8)
  })

  it("never sets master gain above the cap and ramps over FADE_TIME_MS", () => {
    const t = setup()
    t.engine.fadeIn()
    t.ctx.advance(FADE_TIME_MS)
    expect(t.master.gain.peak()).toBeLessThanOrEqual(MASTER_GAIN_CAP)
    const start = t.ctx.currentTime
    t.engine.fadeIn()
    const up = t.master.gain.lastEvent()
    expect(up?.value).toBe(MASTER_GAIN_CAP)
    expect(up?.time).toBeCloseTo(start + FADE_TIME_MS / 1000)
  })

  it("ramps master to 0 over FADE_TIME_MS and suspends afterwards", async () => {
    const t = setup()
    const start = t.ctx.currentTime
    const done = t.engine.fadeOut({ suspend: true })
    const down = t.master.gain.lastEvent()
    expect(down?.value).toBe(0)
    expect(down?.time).toBeCloseTo(start + FADE_TIME_MS / 1000)
    expect(t.ctx.state).toBe("running")
    t.ctx.advance(FADE_TIME_MS)
    await done
    expect(t.ctx.state).toBe("suspended")
    await t.engine.resume()
    expect(t.ctx.state).toBe("running")
  })

  it("does not suspend on fadeOut without the option, or after a fadeIn", async () => {
    const t = setup()
    const plain = t.engine.fadeOut()
    t.ctx.advance(FADE_TIME_MS)
    await plain
    expect(t.ctx.state).toBe("running")
    const cancelled = t.engine.fadeOut({ suspend: true })
    t.engine.fadeIn()
    t.ctx.advance(FADE_TIME_MS)
    await cancelled
    expect(t.ctx.state).toBe("running")
  })

  it("fades ambient to silence over BOARD_FADE_MS on closingFade", () => {
    const t = setup()
    const start = t.ctx.currentTime
    t.engine.closingFade()
    for (const g of [t.droneGain, t.windGain]) {
      const last = g.gain.lastEvent()
      expect(last?.value).toBe(0)
      expect(last?.time).toBeCloseTo(start + BOARD_FADE_MS / 1000)
    }
    // No new voices while closing, and everything is gone after the fade.
    expect(t.newVoices(() => t.engine.playChime())).toHaveLength(0)
    t.ctx.advance(BOARD_FADE_MS + 100)
    expect(t.voices()).toHaveLength(0)
  })

  it("fades the swell and the heartbeat on closingFade", () => {
    const t = setup()
    t.engine.setVeil(10)
    t.engine.setHeartbeatActive(true)
    t.engine.playSwell()
    expect(t.voices().length).toBeGreaterThanOrEqual(2)
    t.engine.closingFade()
    t.ctx.advance(BOARD_FADE_MS + 100)
    expect(t.voices()).toHaveLength(0)
    t.ctx.advance(5000)
    expect(t.voices()).toHaveLength(0)
  })

  it.each([
    ["skip", SKIP_FADE_MS],
    ["cancel", CANCEL_RELEASE_MS],
  ] as const)(
    "releases Event_Sounds over %s and leaves the rest running",
    (mode, fadeMs) => {
      const t = setup()
      t.engine.setVeil(10)
      t.engine.setHeartbeatActive(true)
      t.engine.playSwell()
      t.engine.playCreak()
      const [chime] = t.newVoices(() => t.engine.playChime(700))
      const [slide] = t.newVoices(() => t.engine.playSlide(900))
      const others = t.voices().filter((g) => g !== chime && g !== slide)
      expect(others.length).toBeGreaterThanOrEqual(3)
      const others0 = others.map((g) => g.gain.lastEventTime())

      const start = t.ctx.currentTime
      t.engine.releaseEventSounds(mode)
      for (const g of [chime, slide]) {
        expect(g.gain.lastEvent()?.value).toBe(0)
        expect(g.gain.lastEvent()?.time).toBeCloseTo(start + fadeMs / 1000)
      }
      // Idempotent.
      t.engine.releaseEventSounds(mode)
      t.engine.releaseEventSounds("cancel")

      t.ctx.advance(fadeMs + 60)
      expect(chime.disconnected).toBe(true)
      expect(slide.disconnected).toBe(true)
      others.forEach((g, i) => {
        expect(g.disconnected).toBe(false)
        expect(g.gain.lastEventTime()).toBe(others0[i])
      })
    }
  )

  it("does nothing when releasing with no live Event_Sound", () => {
    const t = setup()
    expect(() => {
      t.engine.releaseEventSounds("skip")
      t.engine.releaseEventSounds("cancel")
    }).not.toThrow()
  })

  it("starts two creaks at least 500 ms apart", () => {
    const t = setup()
    t.engine.playCreak()
    t.engine.playCreak()
    t.ctx.advance(1200)
    const creaks = t
      .voices()
      .concat(
        t.ctx.created.filter(
          (n): n is FakeGain =>
            n instanceof FakeGain && n.disconnected && n.createdAt > 0
        )
      )
    const starts = [
      ...new Set(
        t.ctx.created
          .filter(
            (n): n is FakeGain =>
              n instanceof FakeGain &&
              n !== t.master &&
              n !== t.droneGain &&
              n !== t.windGain &&
              n.gain.peak() > 0.3
          )
          .map((g) => g.createdAt)
      ),
    ].sort((a, b) => a - b)
    expect(creaks.length).toBeGreaterThan(0)
    expect(starts).toHaveLength(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(0.5)
  })

  it("plays the swell once per session and rises over 2 to 4 seconds", () => {
    const t = setup()
    const first = t.newVoices(() => t.engine.playSwell())
    const second = t.newVoices(() => t.engine.playSwell())
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(0)
    const peakEvent = first[0].gain.events.find(
      (e) => e.value === first[0].gain.peak()
    )
    const rise = (peakEvent?.time ?? 0) - first[0].createdAt
    expect(rise).toBeGreaterThanOrEqual(2)
    expect(rise).toBeLessThanOrEqual(4)
  })

  it("disconnects and ends a voice after it finishes", () => {
    const t = setup()
    const [chime] = t.newVoices(() => t.engine.playChime(200))
    t.ctx.advance(300)
    expect(chime.disconnected).toBe(true)
    const sources = t.ctx.created.filter(
      (n) => n instanceof FakeOscillator || n instanceof FakeBufferSource
    )
    expect(sources.filter((s) => s.disconnected).length).toBeGreaterThan(0)
  })

  it("starts every voice envelope at 0 with an attack and release of 5 ms or more", () => {
    const t = setup()
    const made = [
      ...t.newVoices(() => t.engine.playChime(20)),
      ...t.newVoices(() => t.engine.playHesitation(20)),
      ...t.newVoices(() => t.engine.playWordTick()),
    ]
    for (const g of made) {
      const [first, second] = g.gain.events
      expect(first.value).toBe(0)
      expect(second.time - first.time).toBeGreaterThanOrEqual(0.005 - 1e-9)
      expect(g.gain.lastEventTime() - second.time).toBeGreaterThanOrEqual(
        0.005 - 1e-9
      )
    }
  })

  it("stops sources, disconnects nodes and closes the context on dispose", async () => {
    const t = setup()
    t.engine.playSwell()
    t.engine.setVeil(10)
    t.engine.setHeartbeatActive(true)
    const done = t.engine.dispose()
    // Master ramps to 0 before anything is torn down.
    expect(t.master.gain.lastEvent()?.value).toBe(0)
    expect(t.ctx.state).toBe("running")
    t.ctx.advance(FADE_TIME_MS)
    await done
    expect(t.ctx.state).toBe("closed")
    expect(t.ctx.liveNodes()).toHaveLength(0)
    const sources = t.ctx.created.filter(
      (n) => n instanceof FakeOscillator || n instanceof FakeBufferSource
    ) as (FakeOscillator | FakeBufferSource)[]
    expect(sources.every((s) => s.stopCalls.length > 0)).toBe(true)
    // Calling again is harmless and plays nothing.
    await t.engine.dispose()
    expect(t.newVoices(() => t.engine.playChime())).toHaveLength(0)
    // No timers left behind.
    expect(vi.getTimerCount()).toBe(0)
  })

  it("throws when node creation fails so the caller can handle it", () => {
    const ctx = new FakeAudioContext((ms) => vi.advanceTimersByTime(ms))
    ctx.createBiquadFilter = () => {
      throw new Error("no filter")
    }
    expect(() => createSoundEngine(asAudioContext(ctx))).toThrow("no filter")
  })

  it("creates exactly one noise buffer", () => {
    const t = setup()
    t.engine.playSlide(300)
    t.engine.playWordTick()
    t.engine.playCreak()
    expect(t.ctx.buffersCreated).toBe(1)
  })
})
