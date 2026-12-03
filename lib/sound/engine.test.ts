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
import {
  FADE_TIME_MS,
  MASTER_GAIN_CAP,
  createSeededRandom,
} from "@/lib/sound/mapping"
import {
  FakeAudioContext,
  FakeBiquad,
  FakeBufferSource,
  FakeCompressor,
  FakeConvolver,
  FakePanner,
  FakeGain,
  FakeOscillator,
  asAudioContext,
} from "@/lib/sound/test-support/fake-audio"

function setup(seed = 7) {
  const ctx = new FakeAudioContext((ms) => vi.advanceTimersByTime(ms))
  const engine = createSoundEngine(asAudioContext(ctx), {
    random: createSeededRandom(seed),
  })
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

/** Audibility on small speakers. Literal values on purpose: a retune that
 * drops a voice below these must fail. */
describe("sound engine audibility on small speakers", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  type Graph = ReturnType<typeof setup>
  /** Every node that feeds `env`, directly or through other nodes. */
  function upstream(t: Graph, env: FakeGain) {
    const reaches = (node: unknown, seen = new Set<unknown>()): boolean => {
      if (node === env) return true
      if (seen.has(node)) return false
      seen.add(node)
      return [...(node as FakeGain).outputs].some((n) => reaches(n, seen))
    }
    const nodes = t.ctx.created.filter((n) => n !== env && reaches(n))
    return {
      oscillators: nodes.filter(
        (n): n is FakeOscillator => n instanceof FakeOscillator
      ),
      filters: nodes.filter((n): n is FakeBiquad => n instanceof FakeBiquad),
      noise: nodes.filter(
        (n): n is FakeBufferSource => n instanceof FakeBufferSource
      ),
    }
  }
  const freqs = (o: FakeOscillator) => o.frequency.events.map((e) => e.value)
  const minHz = (o: FakeOscillator) => Math.min(o.frequency.value, ...freqs(o))
  const maxHz = (o: FakeOscillator) => Math.max(o.frequency.value, ...freqs(o))

  it("keeps each voice's peak at or above its minimum and near its target", () => {
    const t = setup()
    const peak = (fn: () => void) => t.newVoices(fn)[0].gain.peak()
    const chime = peak(() => t.engine.playChime(500))
    const slide = peak(() => t.engine.playSlide(500))
    const hesitation = peak(() => t.engine.playHesitation(500))
    const creak = peak(() => t.engine.playCreak())
    t.engine.setVeil(10)
    const beat = peak(() => t.engine.setHeartbeatActive(true))
    const swell = peak(() => t.engine.playSwell())
    expect(chime).toBeGreaterThanOrEqual(0.3)
    expect(chime).toBeCloseTo(0.35, 2)
    expect(slide).toBeGreaterThanOrEqual(0.4)
    expect(slide).toBeCloseTo(0.45, 2)
    expect(hesitation).toBeGreaterThanOrEqual(0.35)
    expect(hesitation).toBeCloseTo(0.4, 2)
    expect(creak).toBeGreaterThanOrEqual(0.35)
    expect(creak).toBeCloseTo(0.4, 2)
    expect(beat).toBeGreaterThanOrEqual(0.45)
    expect(beat).toBeCloseTo(0.5, 2)
    expect(swell).toBeGreaterThanOrEqual(0.45)
    expect(swell).toBeCloseTo(0.5, 2)
  })

  it("keeps the order tick < chime < slide and creaks", () => {
    const t = setup()
    const peak = (fn: () => void) => t.newVoices(fn)[0].gain.peak()
    const tick = peak(() => t.engine.playWordTick())
    const chime = peak(() => t.engine.playChime(500))
    const slide = peak(() => t.engine.playSlide(500))
    const hesitation = peak(() => t.engine.playHesitation(500))
    const creak = peak(() => t.engine.playCreak())
    expect(tick).toBeLessThan(chime)
    for (const loud of [slide, hesitation, creak]) {
      expect(chime).toBeLessThan(loud)
    }
  })

  it.each([
    ["hesitation creak", (e: Graph["engine"]) => e.playHesitation(800)],
    ["veil creak", (e: Graph["engine"]) => e.playCreak()],
  ] as const)(
    "gives the %s a 140 to 220 Hz fundamental, harmonics and noise",
    (_name, play) => {
      const t = setup()
      const [env] = t.newVoices(() => play(t.engine))
      const { oscillators, filters, noise } = upstream(t, env)
      expect(oscillators.length).toBeGreaterThanOrEqual(2)
      for (const o of oscillators) {
        expect(o.type).toBe("sawtooth")
        expect(minHz(o)).toBeGreaterThanOrEqual(140)
        expect(maxHz(o)).toBeLessThanOrEqual(220 * 1.02)
      }
      const lowpass = filters.find((f) => f.type === "lowpass")
      expect(lowpass?.frequency.value).toBeGreaterThanOrEqual(900)
      expect(lowpass?.frequency.value).toBeLessThanOrEqual(1400)
      expect(noise).toHaveLength(1)
      expect(filters.some((f) => f.type === "bandpass")).toBe(true)
    }
  )

  it("builds the slide from band-passed noise with a stick-slip gain", () => {
    const t = setup()
    const [env] = t.newVoices(() => t.engine.playSlide(900))
    const { filters, noise, oscillators } = upstream(t, env)
    const bp = filters.find((f) => f.type === "bandpass")
    expect(noise).toHaveLength(1)
    expect(oscillators).toHaveLength(0)
    const hz = bp!.frequency.events.map((e) => e.value)
    expect(Math.min(...hz)).toBeGreaterThanOrEqual(300)
    expect(Math.max(...hz)).toBeLessThanOrEqual(1800)
  })

  it("builds the chime from partials near 880 and 1320 Hz", () => {
    const t = setup()
    const [env] = t.newVoices(() => t.engine.playChime(700))
    const { oscillators } = upstream(t, env)
    expect(
      oscillators.map((o) => o.frequency.value).sort((a, b) => a - b)
    ).toEqual([880, 1320])
    expect(oscillators.every((o) => o.type === "sine")).toBe(true)
    // Soft decay: the envelope ends with an exponential ramp.
    expect(env.gain.events.some((e) => e.type === "exp")).toBe(true)
  })

  it("adds a short 700 to 1200 Hz click to the heartbeat thump", () => {
    const t = setup()
    t.engine.setVeil(10)
    const [env] = t.newVoices(() => t.engine.setHeartbeatActive(true))
    const { oscillators } = upstream(t, env)
    const click = oscillators.find((o) => minHz(o) >= 700)
    const thump = oscillators.find((o) => maxHz(o) <= 100)
    expect(thump).toBeDefined()
    expect(click).toBeDefined()
    expect(minHz(click!)).toBeGreaterThanOrEqual(700)
    expect(maxHz(click!)).toBeLessThanOrEqual(1200)
    // The click's own gain reaches 0 within 40 ms.
    const clickGain = t.ctx.created.find(
      (n): n is FakeGain =>
        n instanceof FakeGain &&
        n.gain.events.length === 2 &&
        click !== undefined &&
        click.outputs.has(n)
    )
    expect(clickGain).toBeDefined()
    const [on, off] = clickGain!.gain.events
    expect(off.value).toBe(0)
    expect(off.time - on.time).toBeLessThanOrEqual(0.04)
  })

  it("adds a rising 200 to 1200 Hz mid layer to the swell", () => {
    const t = setup()
    const [env] = t.newVoices(() => t.engine.playSwell())
    const { oscillators, filters, noise } = upstream(t, env)
    const rising = oscillators.find((o) => minHz(o) >= 200 && maxHz(o) >= 1000)
    expect(rising).toBeDefined()
    expect(freqs(rising!)).toEqual([200, 1200])
    expect(maxHz(rising!)).toBeLessThanOrEqual(1200)
    expect(
      oscillators.filter((o) => maxHz(o) < 200).length
    ).toBeGreaterThanOrEqual(1)
    expect(noise).toHaveLength(1)
    const bp = filters.find((f) => f.type === "bandpass")
    expect(bp?.frequency.events.map((e) => e.value)).toEqual([200, 1200])
  })

  it("keeps fundamental energy above 120 Hz in every voice", () => {
    const t = setup()
    t.engine.setVeil(10)
    const voices = [
      t.newVoices(() => t.engine.playHesitation(800))[0],
      t.newVoices(() => t.engine.playCreak())[0],
      t.newVoices(() => t.engine.playSlide(600))[0],
      t.newVoices(() => t.engine.playChime(700))[0],
      t.newVoices(() => t.engine.setHeartbeatActive(true))[0],
      t.newVoices(() => t.engine.playSwell())[0],
    ]
    for (const env of voices) {
      const { oscillators, filters } = upstream(t, env)
      const tonal = oscillators.some((o) => minHz(o) >= 120)
      const band = filters.some(
        (f) => f.type === "bandpass" && f.frequency.value >= 200
      )
      expect(tonal || band).toBe(true)
    }
  })

  it("routes the master through a limiter and caps the master at 0.3", () => {
    const t = setup()
    const limiter = [...t.master.outputs][0]
    expect(limiter).toBeInstanceOf(FakeCompressor)
    expect(limiter.outputs.has(t.ctx.destination)).toBe(true)
    expect(t.master.outputs.has(t.ctx.destination)).toBe(false)
    expect((limiter as FakeCompressor).ratio.value).toBeGreaterThanOrEqual(12)
    t.engine.fadeIn()
    expect(t.master.gain.peak()).toBeLessThanOrEqual(0.3)
  })

  it("keeps the caps at 8 Event_Sounds and 12 voices", () => {
    const t = setup()
    for (let i = 0; i < 20; i++) t.engine.playChime(700)
    expect(t.voices()).toHaveLength(8)
    t.engine.setVeil(10)
    t.engine.setHeartbeatActive(true)
    t.engine.playSwell()
    for (let i = 0; i < 20; i++) t.engine.playCreak()
    expect(t.voices().length).toBeLessThanOrEqual(12)
  })
})

/** Atmosphere: reverb, scrape, pan and dead air. Literal values throughout;
 * the engine gets a seeded random generator so every run is the same. */
describe("sound engine atmosphere", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })
  type Graph = ReturnType<typeof setup>
  const convolverOf = (t: Graph) =>
    t.ctx.created.find((n): n is FakeConvolver => n instanceof FakeConvolver)!
  const wetSendOf = (t: Graph) => {
    const convolver = convolverOf(t)
    return t.ctx.created.find(
      (n): n is FakeGain => n instanceof FakeGain && n.outputs.has(convolver)
    )!
  }
  const duckOf = (t: Graph) => [...t.droneGain.outputs][0] as FakeGain
  /** Nodes that feed `env`. */
  function feeders(t: Graph, env: FakeGain) {
    const reaches = (node: unknown, seen = new Set<unknown>()): boolean => {
      if (node === env) return true
      if (seen.has(node)) return false
      seen.add(node)
      return [...(node as FakeGain).outputs].some((n) => reaches(n, seen))
    }
    return t.ctx.created.filter((n) => n !== env && reaches(n))
  }
  /** The stick-slip gain: the plain gain between the band-pass and panner. */
  function frictionOf(t: Graph, env: FakeGain) {
    return feeders(t, env).find(
      (n): n is FakeGain =>
        n instanceof FakeGain &&
        [...n.outputs].some((o) => o instanceof FakePanner)
    )!
  }
  const bandpassOf = (t: Graph, env: FakeGain) =>
    feeders(t, env).find(
      (n): n is FakeBiquad => n instanceof FakeBiquad && n.type === "bandpass"
    )!

  describe("room reverb", () => {
    it("generates one 2.5 s stereo impulse response in code", () => {
      const t = setup()
      expect(t.ctx.impulseBuffersCreated).toBe(1)
      const buffer = convolverOf(t).buffer!
      // The fake context runs at 8000 Hz.
      expect(buffer.length).toBe(20000)
      expect(buffer.numberOfChannels).toBe(2)
    })

    it("decays: the start is much louder than the tail", () => {
      const t = setup()
      const data = convolverOf(t).buffer!.getChannelData(0)
      const rms = (from: number, to: number) => {
        let sum = 0
        for (let i = from; i < to; i++) sum += data[i] * data[i]
        return Math.sqrt(sum / (to - from))
      }
      const head = rms(0, 2000)
      const tail = rms(18000, 20000)
      expect(head).toBeGreaterThan(0.1)
      expect(tail).toBeLessThan(head / 20)
    })

    it("is deterministic for a seed and differs between seeds", () => {
      const a = convolverOf(setup(1)).buffer!.getChannelData(0)
      const b = convolverOf(setup(1)).buffer!.getChannelData(0)
      const c = convolverOf(setup(2)).buffer!.getChannelData(0)
      expect(Array.from(a.slice(0, 50))).toEqual(Array.from(b.slice(0, 50)))
      expect(Array.from(a.slice(0, 50))).not.toEqual(Array.from(c.slice(0, 50)))
    })

    it("keeps the wet send above 0 and at most 0.35, into the master", () => {
      const t = setup()
      const send = wetSendOf(t)
      expect(send.gain.value).toBeGreaterThanOrEqual(0.2)
      expect(send.gain.value).toBeLessThanOrEqual(0.35)
      expect(convolverOf(t).outputs.has(t.master)).toBe(true)
    })

    it("sends event sounds to the reverb and nothing else", () => {
      const t = setup()
      t.engine.setVeil(10)
      const send = wetSendOf(t)
      const eventPlays = [
        () => t.engine.playHesitation(500),
        () => t.engine.playSlide(500),
        () => t.engine.playChime(500),
        () => t.engine.playWordTick(),
      ]
      for (const play of eventPlays) {
        const [env] = t.newVoices(play)
        expect(env.outputs.has(send)).toBe(true)
        expect(env.outputs.has(t.master)).toBe(true)
      }
      const others = [
        () => t.engine.playCreak(),
        () => t.engine.setHeartbeatActive(true),
        () => t.engine.playSwell(),
      ]
      for (const play of others) {
        const [env] = t.newVoices(play)
        expect(env.outputs.has(send)).toBe(false)
      }
    })

    it("keeps the master cap at 0.3", () => {
      const t = setup()
      t.engine.fadeIn()
      expect(t.master.gain.peak()).toBeLessThanOrEqual(0.3)
    })
  })

  describe("scrape", () => {
    it("keeps the 0.45 peak ceiling and the length from durationMs", () => {
      const t = setup()
      const [env] = t.newVoices(() => t.engine.playSlide(700, { x: 20 }))
      expect(env.gain.peak()).toBeCloseTo(0.45, 2)
      expect(env.gain.peak()).toBeLessThanOrEqual(0.45 + 1e-9)
      expect(t.lengthMs(env)).toBe(700)
    })

    it("jumps irregularly between sticking and slipping levels", () => {
      const t = setup()
      const [env] = t.newVoices(() => t.engine.playSlide(900))
      const levels = frictionOf(t, env)
        .gain.events.filter((e) => e.type === "linear" || e.time === 0)
        .map((e) => e.value)
      expect(levels.length).toBeGreaterThanOrEqual(8)
      for (const level of levels) {
        expect(level).toBeGreaterThanOrEqual(0.1)
        expect(level).toBeLessThanOrEqual(1)
      }
      expect(new Set(levels.map((v) => v.toFixed(3))).size).toBeGreaterThan(5)
      // Both low (sticking) and high (slipping) segments occur.
      expect(levels.every((v) => v <= 0.35 || v >= 0.65)).toBe(true)
      expect(Math.min(...levels)).toBeLessThanOrEqual(0.35)
      expect(Math.max(...levels)).toBeGreaterThanOrEqual(0.65)
    })

    it("is deterministic for a seed", () => {
      const run = (seed: number) => {
        const t = setup(seed)
        const [env] = t.newVoices(() => t.engine.playSlide(900))
        return frictionOf(t, env).gain.events.map((e) => e.value)
      }
      expect(run(3)).toEqual(run(3))
      expect(run(3)).not.toEqual(run(4))
    })

    it("lets the centre frequency follow the planchette speed", () => {
      const centreRange = (distance: number) => {
        const t = setup()
        const [env] = t.newVoices(() =>
          t.engine.playSlide(900, { x: 50, distance })
        )
        const hz = bandpassOf(t, env).frequency.events.map((e) => e.value)
        return { min: Math.min(...hz), max: Math.max(...hz) }
      }
      const slow = centreRange(5)
      const fast = centreRange(90)
      expect(slow.min).toBeGreaterThanOrEqual(300)
      expect(slow.max).toBeLessThan(600)
      expect(fast.max).toBeGreaterThanOrEqual(1700)
      expect(fast.max).toBeLessThanOrEqual(1800)
      // The sweep rises and falls with the bell-shaped speed.
      const t = setup()
      const [env] = t.newVoices(() =>
        t.engine.playSlide(900, { x: 50, distance: 90 })
      )
      const hz = bandpassOf(t, env).frequency.events.map((e) => e.value)
      expect(hz[hz.length - 1]).toBeLessThan(Math.max(...hz))
      expect(hz[0]).toBeLessThan(Math.max(...hz))
    })
  })

  describe("stereo pan", () => {
    const panOf = (x: number | undefined) => {
      const t = setup()
      const [env] = t.newVoices(() =>
        t.engine.playSlide(500, x === undefined ? {} : { x })
      )
      const panner = feeders(t, env).find(
        (n): n is FakePanner => n instanceof FakePanner
      )!
      expect(panner.outputs.has(env)).toBe(true)
      return panner.pan.value
    }
    it("pans by the planchette x position from -0.8 to 0.8", () => {
      expect(panOf(0)).toBeCloseTo(-0.8, 5)
      expect(panOf(15)).toBeCloseTo(-0.56, 5)
      expect(panOf(50)).toBeCloseTo(0, 5)
      expect(panOf(85)).toBeCloseTo(0.56, 5)
      expect(panOf(100)).toBeCloseTo(0.8, 5)
    })
    it("clamps off-board positions and centres a missing one", () => {
      expect(panOf(-40)).toBeCloseTo(-0.8, 5)
      expect(panOf(240)).toBeCloseTo(0.8, 5)
      expect(panOf(Number.NaN)).toBe(0)
      expect(panOf(undefined)).toBe(0)
    })
  })

  describe("dead air", () => {
    it("ducks drone and wind to 10% over 150 ms while a hesitation plays", () => {
      const t = setup()
      const duck = duckOf(t)
      expect(duck.gain.value).toBe(1)
      expect(t.windGain.outputs.has(duck)).toBe(true)
      const start = t.ctx.currentTime
      t.engine.playHesitation(1000)
      const last = duck.gain.lastEvent()
      expect(last?.value).toBeCloseTo(0.1, 5)
      expect(last?.time).toBeCloseTo(start + 0.15, 5)
    })

    it("restores over 400 ms when the hesitation ends", () => {
      const t = setup()
      const duck = duckOf(t)
      t.engine.playHesitation(1000)
      t.ctx.advance(1000)
      const last = duck.gain.lastEvent()
      expect(last?.value).toBe(1)
      expect(last?.time).toBeCloseTo(1 + 0.4, 2)
    })

    it.each(["skip", "cancel"] as const)("restores at once on %s", (mode) => {
      const t = setup()
      const duck = duckOf(t)
      t.engine.playHesitation(1000)
      t.ctx.advance(300)
      const now = t.ctx.currentTime
      t.engine.releaseEventSounds(mode)
      const last = duck.gain.lastEvent()
      expect(last?.value).toBe(1)
      expect(last!.time - now).toBeLessThanOrEqual(0.01)
      // The later cleanup of the faded voice does not duck again.
      t.ctx.advance(500)
      expect(duck.gain.lastEvent()?.value).toBe(1)
    })

    it("restores only when the last overlapping hesitation ends", () => {
      const t = setup()
      const duck = duckOf(t)
      t.engine.playHesitation(600)
      t.ctx.advance(300)
      t.engine.playHesitation(600)
      t.ctx.advance(400)
      expect(duck.gain.lastEvent()?.value).toBeCloseTo(0.1, 5)
      t.ctx.advance(300)
      expect(duck.gain.lastEvent()?.value).toBe(1)
    })

    it("restores when the hesitation ends even if a slide, chime or tick still plays", () => {
      const t = setup()
      const duck = duckOf(t)
      t.engine.playHesitation(500)
      t.engine.playSlide(900)
      t.engine.playChime(700)
      t.engine.playWordTick()
      t.ctx.advance(500)
      expect(duck.gain.lastEvent()?.value).toBe(1)
      expect(duck.gain.lastEvent()?.time).toBeCloseTo(0.5 + 0.4, 2)
    })

    it("leaves the drone and wind levels to the veil, and other voices alone", () => {
      const t = setup()
      const duck = duckOf(t)
      t.engine.playSlide(500)
      t.engine.playChime(500)
      t.engine.playWordTick()
      t.engine.playHesitation(0)
      expect(duck.gain.events).toHaveLength(0)
      t.engine.playHesitation(1000)
      const duckEvents = duck.gain.events.length
      const droneBefore = t.droneGain.gain.lastEvent()!.value
      t.engine.setVeil(10)
      expect(duck.gain.events).toHaveLength(duckEvents)
      expect(t.droneGain.gain.lastEvent()!.value).toBeGreaterThan(droneBefore)
    })
  })
})
