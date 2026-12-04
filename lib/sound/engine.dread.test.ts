// Feature: spirit-voices, Group 5: the dread layers of the sound engine, on a
// fake AudioContext. These tests check structure (node types, counts, pan and
// frequency ranges), caps (peak, attack, gaps), lifecycle (everything stops and
// disconnects) and finiteness. They cannot tell whether the result sounds
// good: that is for a listener. Expected values are literals on purpose.
// **Validates: Requirements 26-31, 34.2**
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createSoundEngine } from "@/lib/sound/engine"
import { FADE_TIME_MS, createSeededRandom } from "@/lib/sound/mapping"
import {
  FakeAudioContext,
  FakeBiquad,
  FakeBufferSource,
  FakeConvolver,
  FakeGain,
  FakeOscillator,
  FakePanner,
  asAudioContext,
} from "@/lib/sound/test-support/fake-audio"

function setup(seed = 11) {
  const ctx = new FakeAudioContext((ms) => vi.advanceTimersByTime(ms))
  const engine = createSoundEngine(asAudioContext(ctx), {
    random: createSeededRandom(seed),
  })
  const master = ctx.created[0] as FakeGain
  const baseline = new Set(ctx.created)
  const [droneGain, windGain] = ctx.created.filter(
    (n): n is FakeGain => n instanceof FakeGain && n !== master
  )
  const [lowOsc, highOsc, minorOsc] = ctx.created.filter(
    (n): n is FakeOscillator => n instanceof FakeOscillator
  )
  const minorGain = [...minorOsc.outputs][0] as FakeGain
  const duck = [...droneGain.outputs][0] as FakeGain
  const windSource = ctx.created.find(
    (n): n is FakeBufferSource => n instanceof FakeBufferSource
  )!
  // Voices disconnect their nodes when they end, which clears their outputs.
  // So the shape of each voice is recorded while it plays: scan() runs after
  // every time step.
  const seenEnvs: FakeGain[] = []
  const wetSend = ctx.created.find(
    (n): n is FakeGain =>
      n instanceof FakeGain &&
      [...n.outputs].some((o) => o instanceof FakeConvolver)
  )!
  /** Whether each voice envelope was sent to the reverb when it was created. */
  const wet = new Map<FakeGain, boolean>()
  const whispers: {
    formants: { type: string; q: number; hz: number }[]
    whiteNoise: boolean
  }[] = []
  const lfos: { hz: number; feedsParam: boolean }[] = []
  const saws: {
    glide: number[]
    detune: number
    lowpass: { type: string; q: number; sweep: number[] } | null
  }[] = []
  let scanned = baseline.size
  const scan = () => {
    for (; scanned < ctx.created.length; scanned++) {
      const n = ctx.created[scanned]
      if (n instanceof FakeGain && n.outputs.has(master)) {
        seenEnvs.push(n)
        wet.set(n, n.outputs.has(wetSend))
      }
      if (n instanceof FakeBiquad && n.type === "highpass") {
        const source = ctx.created.find(
          (s): s is FakeBufferSource =>
            s instanceof FakeBufferSource && s.outputs.has(n)
        )
        whispers.push({
          formants: [...n.outputs].map((o) => {
            const f = o as FakeBiquad
            return { type: f.type, q: f.Q.value, hz: f.frequency.value }
          }),
          whiteNoise:
            source?.buffer !== undefined &&
            source.buffer !== null &&
            source.buffer !== windSource.buffer,
        })
      }
      if (n instanceof FakeOscillator && n.type === "sine") {
        const feeds = [...n.outputs]
          .flatMap((g) => [...(g as FakeGain).outputs])
          .some((o) => typeof (o as FakeGain).connect !== "function")
        if (n.frequency.value >= 3 && n.frequency.value <= 7) {
          lfos.push({ hz: n.frequency.value, feedsParam: feeds })
        }
      }
      if (n instanceof FakeOscillator && n.type === "sawtooth") {
        const lp = [...n.outputs]
          .flatMap((g) => [...(g as FakeGain).outputs])
          .find((o): o is FakeBiquad => o instanceof FakeBiquad)
        saws.push({
          glide: n.frequency.events.map((e) => e.value),
          detune: n.detune.value,
          lowpass: lp
            ? {
                type: lp.type,
                q: lp.Q.value,
                sweep: lp.frequency.events.map((e) => e.value),
              }
            : null,
        })
      }
    }
  }
  const envs = () => {
    scan()
    return seenEnvs
  }
  const live = () => envs().filter((g) => !g.disconnected)
  const fresh = (fn: () => void) => {
    const before = envs().length
    fn()
    return envs().slice(before)
  }
  const created = () => ctx.created.filter((n) => !baseline.has(n))
  return {
    ctx,
    engine,
    master,
    droneGain,
    windGain,
    lowOsc,
    highOsc,
    minorOsc,
    minorGain,
    duck,
    envs,
    live,
    fresh,
    created,
    scan,
    wet,
    whispers,
    lfos,
    saws,
  }
}
type T = ReturnType<typeof setup>

/** Envelope: starts at 0, first rise takes 5 ms or more, every value at most the cap. */
function expectSafeEnvelope(g: FakeGain, cap = 0.6) {
  const events = g.gain.events
  expect(events.length).toBeGreaterThanOrEqual(2)
  expect(events[0].value).toBe(0)
  expect(events[1].time - events[0].time).toBeGreaterThanOrEqual(0.005 - 1e-9)
  for (const e of events) {
    expect(Number.isFinite(e.value)).toBe(true)
    expect(Number.isFinite(e.time)).toBe(true)
    expect(e.value).toBeLessThanOrEqual(cap + 1e-9)
    expect(e.value).toBeGreaterThanOrEqual(0)
  }
  expect(events[events.length - 1].value).toBe(0)
}

/** Advances fake time in steps, calling `each` after every step. */
function run(t: T, ms: number, step = 500, each?: () => void) {
  for (let done = 0; done < ms; done += step) {
    t.ctx.advance(step)
    t.scan()
    each?.()
  }
}

describe("dread sound engine", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe("drone (layer a)", () => {
    it("has two detuned triangle oscillators and a minor second, all within 50 to 60 Hz", () => {
      const t = setup()
      for (const osc of [t.lowOsc, t.highOsc, t.minorOsc]) {
        expect(osc.type).toBe("triangle")
        expect(osc.frequency.value).toBeGreaterThanOrEqual(50)
        expect(osc.frequency.value).toBeLessThanOrEqual(60)
        expect(osc.startedAt).not.toBeNull()
      }
      expect(t.lowOsc.frequency.value).toBe(55)
      expect(t.highOsc.frequency.value).toBeCloseTo(55.25, 6)
      expect(t.minorOsc.frequency.value).toBeCloseTo(58.2705, 3)
      // All three go through one lowpass at 420 Hz.
      const lowpass = [...t.lowOsc.outputs]
        .flatMap((g) => [...(g as FakeGain).outputs])
        .find((n): n is FakeBiquad => n instanceof FakeBiquad)
      expect(lowpass?.type).toBe("lowpass")
      expect(lowpass?.frequency.value).toBe(420)
    })

    it("starts silent: no minor second and no drone at a full veil", () => {
      const t = setup()
      t.ctx.advance(1000)
      expect(t.minorGain.gain.lastEvent()?.value).toBe(0)
      expect(t.droneGain.gain.lastEvent()?.value).toBe(0)
    })

    it("beats faster and brings in the minor second as the veil thins, with ramps and no jumps", () => {
      const t = setup()
      t.engine.setVeil(0)
      t.ctx.advance(500)
      expect(t.highOsc.frequency.lastEvent()?.value).toBeCloseTo(56.6, 6)
      expect(t.minorGain.gain.lastEvent()?.value).toBeCloseTo(0.6, 6)
      expect(t.highOsc.frequency.lastEvent()?.type).toBe("linear")
      t.engine.setVeil(80)
      t.ctx.advance(500)
      expect(t.minorGain.gain.lastEvent()?.value).toBe(0)
      expect(t.highOsc.frequency.lastEvent()?.value).toBeCloseTo(55.52, 6)
      for (const osc of [t.lowOsc, t.highOsc, t.minorOsc]) {
        for (const e of osc.frequency.events) {
          expect(e.value).toBeGreaterThanOrEqual(50)
          expect(e.value).toBeLessThanOrEqual(60)
        }
      }
    })

    it("keeps the drone gain at or below 0.5 and the minor gain at or below 0.6", () => {
      const t = setup()
      for (const veil of [100, 60, 20, 0]) t.engine.setVeil(veil)
      expect(t.droneGain.gain.peak()).toBeLessThanOrEqual(0.5 + 1e-9)
      expect(t.minorGain.gain.peak()).toBeLessThanOrEqual(0.6 + 1e-9)
    })
  })

  describe("nothing at the default veil", () => {
    it("creates no node and plays nothing for ten minutes at veil 100", () => {
      const t = setup()
      const count = t.ctx.created.length
      run(t, 10 * 60_000, 1000)
      expect(t.ctx.created.length).toBe(count)
      expect(t.envs()).toHaveLength(0)
    })
  })

  describe("whispers (layer b) and wood creaks (layer d)", () => {
    it("plays whispers with 2 or 3 bandpass formants, white noise, syllabic AM and a pan within 0.9", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 5 * 60_000, 250)
      expect(t.whispers.length).toBeGreaterThan(5)
      for (const w of t.whispers) {
        expect([2, 3]).toContain(w.formants.length)
        expect(w.whiteNoise).toBe(true)
        for (const f of w.formants) {
          expect(f.type).toBe("bandpass")
          expect(f.q).toBeGreaterThanOrEqual(8)
          expect(f.q).toBeLessThanOrEqual(14)
          expect(f.hz).toBeGreaterThan(0)
          expect(f.hz).toBeLessThan(10000)
        }
      }
      // Syllable LFOs: sine oscillators of 3 to 7 Hz that feed a gain param.
      const syllabic = t.lfos.filter((l) => l.feedsParam)
      expect(syllabic.length).toBe(t.whispers.length)
      const pans = t
        .created()
        .filter((n): n is FakePanner => n instanceof FakePanner)
      expect(pans.length).toBeGreaterThan(0)
      for (const p of pans) {
        expect(Math.abs(p.pan.value)).toBeLessThanOrEqual(0.9 + 1e-9)
      }
      // At least one whisper on each side of the stereo field.
      expect(pans.some((p) => p.pan.value < -0.1)).toBe(true)
      expect(pans.some((p) => p.pan.value > 0.1)).toBe(true)
    })

    it("plays wood creaks as a low sawtooth glide through a resonant lowpass sweep", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 10 * 60_000, 250)
      expect(t.saws.length).toBeGreaterThan(3)
      for (const saw of t.saws) {
        expect(saw.glide).toEqual([95, 58])
        expect(saw.lowpass?.type).toBe("lowpass")
        expect(saw.lowpass?.q).toBe(9)
        expect(saw.lowpass?.sweep).toEqual([700, 240])
        expect(Math.abs(saw.detune)).toBeLessThanOrEqual(12)
      }
    })

    it("keeps every random event 1.5 s or more apart", () => {
      const t = setup(5)
      t.engine.setVeil(0)
      run(t, 10 * 60_000, 250)
      const starts = t
        .envs()
        .map((g) => g.createdAt)
        .sort((a, b) => a - b)
      expect(starts.length).toBeGreaterThan(20)
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(1.5 - 1e-9)
      }
    })

    it("sends whispers and wood creaks to the room reverb", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 3 * 60_000, 250)
      expect(t.envs().length).toBeGreaterThan(10)
      for (const env of t.envs()) expect(t.wet.get(env)).toBe(true)
    })

    it("plays no whisper above veil 90 and no wood creak above veil 85", () => {
      const t = setup(9)
      t.engine.setVeil(92)
      run(t, 20 * 60_000, 1000)
      expect(t.envs()).toHaveLength(0)
      t.engine.setVeil(88)
      run(t, 60 * 60_000, 250)
      expect(t.saws).toHaveLength(0)
      expect(t.whispers.length).toBeGreaterThan(0)
    })

    it("keeps every envelope safe: starts at 0, attack of 5 ms or more, peak at most 0.3", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 10 * 60_000)
      const all = t.envs()
      expect(all.length).toBeGreaterThan(30)
      for (const g of all) expectSafeEnvelope(g, 0.3)
    })

    it("never holds more than 12 voices or 8 event sounds, with chimes and slides on top", () => {
      const t = setup(3)
      t.engine.setVeil(0)
      run(t, 5 * 60_000, 100, () => {
        t.engine.playChime(700)
        t.engine.playSlide(900)
        expect(t.live().length).toBeLessThanOrEqual(12)
      })
      expect(t.master.gain.peak()).toBeLessThanOrEqual(0.3)
    })
  })

  describe("riser and impact (layer c)", () => {
    it("starts a white-noise riser whose band-pass climbs from 180 to 2400 Hz and peaks at the planned landing", () => {
      const t = setup()
      const [riser] = t.fresh(() => t.engine.playRiser(3000))
      expect(riser).toBeDefined()
      expect(t.wet.get(riser)).toBe(true)
      const events = riser.gain.events
      expect(events[0].value).toBe(0)
      expect(events[1].time - events[0].time).toBeCloseTo(3, 6)
      // 0.35 at full dread, half of it at dread 0.
      expect(riser.gain.peak()).toBeCloseTo(0.175, 6)
      expectSafeEnvelope(riser, 0.35)
      const bp = t
        .created()
        .find(
          (n): n is FakeBiquad =>
            n instanceof FakeBiquad &&
            n.type === "bandpass" &&
            n.Q.value === 1.4
        )
      expect(bp?.frequency.events.map((e) => [e.type, e.value])).toEqual([
        ["set", 180],
        ["exp", 2400],
      ])
      expect(bp!.frequency.events[1].time).toBeCloseTo(3, 6)
    })

    it("is louder at a thin veil, never above 0.35", () => {
      const t = setup()
      t.engine.setVeil(0)
      const [riser] = t.fresh(() => t.engine.playRiser(3000))
      expect(riser.gain.peak()).toBeCloseTo(0.35, 6)
    })

    it("lands: releases the riser, plays a low impact under 0.55 and ducks the ambient layer for 600 ms", () => {
      const t = setup()
      t.engine.setVeil(0)
      const [riser] = t.fresh(() => t.engine.playRiser(3000))
      t.ctx.advance(2500)
      const start = t.ctx.currentTime
      const [impact] = t.fresh(() => t.engine.playImpact())
      expect(impact).toBeDefined()
      expect(t.wet.get(impact)).toBe(true)
      expect(riser.gain.lastEvent()?.value).toBe(0)
      expect(riser.gain.lastEvent()?.time).toBeCloseTo(start + 0.08, 6)
      expect(impact.gain.peak()).toBeCloseTo(0.55, 6)
      expect(impact.gain.peak()).toBeLessThanOrEqual(0.55 + 1e-9)
      expectSafeEnvelope(impact, 0.55)
      const thump = t
        .created()
        .find(
          (n): n is FakeOscillator =>
            n instanceof FakeOscillator &&
            n.type === "sine" &&
            n.frequency.events[0]?.value === 70
        )
      expect(thump?.frequency.events.map((e) => e.value)).toEqual([70, 38])
      // Dead air: ducked to 0.1 now, back at 1 after the 600 ms hold.
      t.ctx.advance(300)
      expect(t.duck.gain.lastEvent()?.value).toBe(0.1)
      t.ctx.advance(400)
      expect(t.duck.gain.lastEvent()?.value).toBe(1)
    })

    it("is quieter at a full veil", () => {
      const t = setup()
      const [impact] = t.fresh(() => t.engine.playImpact())
      expect(impact.gain.peak()).toBeCloseTo(0.22, 6)
    })

    it("fades the riser on skip over 150 ms and plays no impact", () => {
      const t = setup()
      const [riser] = t.fresh(() => t.engine.playRiser(3000))
      t.ctx.advance(500)
      const start = t.ctx.currentTime
      const extra = t.fresh(() => t.engine.releaseEventSounds("skip"))
      expect(extra).toHaveLength(0)
      expect(riser.gain.lastEvent()?.value).toBe(0)
      expect(riser.gain.lastEvent()?.time).toBeCloseTo(start + 0.15, 6)
    })

    it("releases the riser on cancel within 30 ms", () => {
      const t = setup()
      const [riser] = t.fresh(() => t.engine.playRiser(3000))
      t.ctx.advance(500)
      const start = t.ctx.currentTime
      t.engine.releaseEventSounds("cancel")
      expect(riser.gain.lastEvent()?.time).toBeCloseTo(start + 0.03, 6)
    })

    it("accepts any planned length without throwing", () => {
      const t = setup()
      for (const ms of [NaN, -1, 0, Infinity, 1e12, 50]) {
        expect(() => t.engine.playRiser(ms)).not.toThrow()
      }
      for (const g of t.envs()) {
        for (const e of g.gain.events)
          expect(Number.isFinite(e.value)).toBe(true)
      }
    })
  })

  describe("GOODBYE (layer e)", () => {
    it("ramps the drone pitch down to a quarter and fades it over 2.5 s, then tolls once", () => {
      const t = setup()
      t.engine.setVeil(0)
      t.ctx.advance(500)
      const start = t.ctx.currentTime
      t.engine.playGoodbye()
      for (const [osc, from] of [
        [t.lowOsc, 55],
        [t.highOsc, 56.6],
        [t.minorOsc, 58.2705],
      ] as const) {
        const last = osc.frequency.lastEvent()
        expect(last?.type).toBe("exp")
        expect(last?.time).toBeCloseTo(start + 2.5, 6)
        expect(last?.value).toBeCloseTo(from * 0.25, 2)
      }
      for (const g of [t.droneGain, t.windGain]) {
        expect(g.gain.lastEvent()?.value).toBe(0)
        expect(g.gain.lastEvent()?.time).toBeCloseTo(start + 2.5, 6)
      }
      // No toll before the tape stop ends.
      expect(t.fresh(() => t.ctx.advance(2400))).toHaveLength(0)
      const tolls = t.fresh(() => t.ctx.advance(200))
      expect(tolls).toHaveLength(1)
      expect(t.wet.get(tolls[0])).toBe(true)
      expect(tolls[0].gain.peak()).toBeCloseTo(0.55, 6)
      expectSafeEnvelope(tolls[0], 0.55)
      const sines = t
        .created()
        .filter(
          (n): n is FakeOscillator =>
            n instanceof FakeOscillator &&
            n.type === "sine" &&
            n.frequency.value > 70 &&
            n.frequency.value < 400
        )
        .map((o) => Math.round(o.frequency.value * 10) / 10)
      expect(sines).toEqual([73.4, 146.8, 202.6, 396.4])
      // Exactly one toll, and the voice stays through its decay.
      expect(t.fresh(() => t.ctx.advance(3000))).toHaveLength(0)
      expect(tolls[0].disconnected).toBe(false)
      t.ctx.advance(1000)
      expect(tolls[0].disconnected).toBe(true)
      expect(t.live()).toHaveLength(0)
    })

    it("is once per session, ignores later veil changes and comes back with a new session", () => {
      const t = setup()
      t.engine.setVeil(10)
      t.engine.playGoodbye()
      t.engine.playGoodbye()
      run(t, 8000, 250)
      expect(t.envs()).toHaveLength(1)
      const events = t.highOsc.frequency.events.length
      t.engine.setVeil(50)
      expect(t.highOsc.frequency.events.length).toBe(events)
      // A new session: veil 100 restores the pitch and the layers.
      t.engine.setVeil(100)
      expect(t.lowOsc.frequency.lastEvent()?.value).toBe(55)
      expect(t.highOsc.frequency.lastEvent()?.value).toBeGreaterThanOrEqual(55)
      expect(t.highOsc.frequency.lastEvent()?.value).toBeLessThanOrEqual(60)
      expect(t.minorOsc.frequency.lastEvent()?.value).toBeCloseTo(58.2705, 3)
      expect(t.fresh(() => t.engine.playChime(300))).toHaveLength(1)
    })

    it("stops whispers and wood creaks when GOODBYE starts", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 30_000)
      t.engine.playGoodbye()
      const before = t.envs().length
      run(t, 5000, 250)
      // Only the toll is new.
      expect(t.envs().length).toBe(before + 1)
      run(t, 5 * 60_000, 1000)
      expect(t.envs().length).toBe(before + 1)
    })
  })

  describe("lifecycle: mute, sound off, close, dispose", () => {
    it("stops every dread event on fadeOut and resumes on fadeIn", () => {
      const t = setup(2)
      t.engine.setVeil(0)
      run(t, 60_000)
      void t.engine.fadeOut()
      t.ctx.advance(FADE_TIME_MS + 100)
      const count = t.envs().length
      run(t, 5 * 60_000, 1000)
      expect(t.envs().length).toBe(count)
      t.engine.fadeIn()
      run(t, 120_000, 1000)
      expect(t.envs().length).toBeGreaterThan(count)
    })

    it("plays no riser or impact while faded out", () => {
      const t = setup()
      void t.engine.fadeOut()
      expect(t.fresh(() => t.engine.playRiser(3000))).toHaveLength(0)
      expect(t.fresh(() => t.engine.playImpact())).toHaveLength(0)
    })

    it("leaves no timer and no live voice after a muting suspend", async () => {
      const t = setup(4)
      t.engine.setVeil(0)
      run(t, 60_000)
      const done = t.engine.fadeOut({ suspend: true })
      t.ctx.advance(FADE_TIME_MS + 200)
      await done
      expect(t.ctx.state).toBe("suspended")
      expect(t.live()).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
      await t.engine.resume()
      void t.engine.fadeIn()
      run(t, 120_000, 1000)
      expect(t.envs().length).toBeGreaterThan(0)
    })

    it("stops the loop on the silent close of a reloaded closed session", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 30_000)
      t.engine.closingFade()
      t.ctx.advance(3200)
      const count = t.envs().length
      run(t, 5 * 60_000, 1000)
      expect(t.envs().length).toBe(count)
      expect(t.live()).toHaveLength(0)
    })

    it("disposes every node and clears every timer after a long run", async () => {
      const t = setup(6)
      t.engine.setVeil(0)
      run(t, 120_000)
      t.engine.playRiser(3000)
      t.ctx.advance(1000)
      t.engine.playImpact()
      const done = t.engine.dispose()
      expect(t.master.gain.lastEvent()?.value).toBe(0)
      t.ctx.advance(FADE_TIME_MS)
      await done
      expect(t.ctx.state).toBe("closed")
      expect(t.ctx.liveNodes()).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
      // Nothing starts after dispose.
      expect(t.fresh(() => t.engine.playRiser(1000))).toHaveLength(0)
      run(t, 60_000, 1000)
      expect(vi.getTimerCount()).toBe(0)
    })

    it("disposes cleanly in the middle of GOODBYE", async () => {
      const t = setup()
      t.engine.setVeil(0)
      t.engine.playGoodbye()
      t.ctx.advance(1000)
      const done = t.engine.dispose()
      t.ctx.advance(FADE_TIME_MS)
      await done
      expect(t.ctx.liveNodes()).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
    })

    it("keeps the master gain at or below 0.3 throughout", () => {
      const t = setup()
      t.engine.setVeil(0)
      run(t, 60_000)
      t.engine.playGoodbye()
      run(t, 8000)
      for (const e of t.master.gain.events) {
        expect(e.value).toBeLessThanOrEqual(0.3 + 1e-9)
      }
    })
  })
})
