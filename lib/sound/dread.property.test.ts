// Feature: spirit-voices, Group 5: the dread mapping, the tuning block and the
// pure planners. Expected values are literals on purpose. These tests check
// ranges, caps and finiteness. They say nothing about how the sound sounds.
// **Validates: Requirements 25, 26.2-26.5, 27.1-27.2, 28.2-28.3, 29.4, 30.2, 31, 33.2, 34.1**
import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  impactPlan,
  initialPlannerState,
  planDreadEvents,
  riserPlan,
  tapeStopPlan,
  tollPlan,
  whisperPlan,
  woodCreakPlan,
  type DreadPlannerState,
} from "@/lib/sound/dread-schedule"
import { DREAD_TUNING } from "@/lib/sound/dread-tuning"
import {
  createSeededRandom,
  dreadFromVeil,
  droneBeatHz,
  droneFrequencies,
  eventMeanGapMs,
  minorSecondGain,
} from "@/lib/sound/mapping"

const anyNumber = fc.oneof(
  fc.double({ noNaN: false }),
  fc.constantFrom(NaN, Infinity, -Infinity, 0, -0, 1e308, -1e308, 100, 50),
  fc.integer({ min: -200, max: 300 })
)
const seed = fc.integer({ min: 0, max: 2 ** 31 })
const finiteIn = (value: number, low: number, high: number) =>
  Number.isFinite(value) && value >= low - 1e-9 && value <= high + 1e-9

describe("dreadFromVeil", () => {
  it("is 0 at veil 100, 1 at veil 0 and 0.5 at veil 50", () => {
    expect(dreadFromVeil(100)).toBe(0)
    expect(dreadFromVeil(0)).toBe(1)
    expect(dreadFromVeil(50)).toBe(0.5)
    expect(dreadFromVeil(70)).toBeCloseTo(0.3, 10)
  })
  it("treats NaN as a full veil and clamps every other input", () => {
    expect(dreadFromVeil(NaN)).toBe(0)
    expect(dreadFromVeil(-5)).toBe(1)
    expect(dreadFromVeil(1e9)).toBe(0)
    expect(dreadFromVeil(Infinity)).toBe(1)
    expect(dreadFromVeil(-Infinity)).toBe(1)
  })
  it("is finite and in [0, 1] for any number", () => {
    fc.assert(
      fc.property(anyNumber, (veil) => {
        expect(finiteIn(dreadFromVeil(veil), 0, 1)).toBe(true)
      })
    )
  })
  it("never falls as the veil thins", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 150, noNaN: true }),
        fc.double({ min: -50, max: 150, noNaN: true }),
        (a, b) => {
          const [thick, thin] = a >= b ? [a, b] : [b, a]
          expect(dreadFromVeil(thin)).toBeGreaterThanOrEqual(
            dreadFromVeil(thick)
          )
        }
      )
    )
  })
})

describe("drone mapping", () => {
  it("keeps every drone frequency between 50 and 60 Hz", () => {
    fc.assert(
      fc.property(anyNumber, (dread) => {
        const f = droneFrequencies(dread)
        for (const hz of [f.lowHz, f.highHz, f.minorSecondHz]) {
          expect(finiteIn(hz, 50, 60)).toBe(true)
        }
        expect(f.highHz).toBeGreaterThanOrEqual(f.lowHz)
      })
    )
  })
  it("beats at 0.25 Hz at dread 0 and 1.6 Hz at dread 1, rising", () => {
    expect(droneBeatHz(0)).toBeCloseTo(0.25, 10)
    expect(droneBeatHz(1)).toBeCloseTo(1.6, 10)
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a]
          expect(droneBeatHz(high)).toBeGreaterThanOrEqual(droneBeatHz(low))
        }
      )
    )
    expect(droneFrequencies(0).lowHz).toBe(55)
    expect(droneFrequencies(0).minorSecondHz).toBeCloseTo(58.2705, 3)
  })
  it("fades the minor second in only above dread 0.25, up to 0.6", () => {
    expect(minorSecondGain(0)).toBe(0)
    expect(minorSecondGain(0.25)).toBe(0)
    expect(minorSecondGain(1)).toBeCloseTo(0.6, 10)
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a]
          expect(minorSecondGain(high)).toBeGreaterThanOrEqual(
            minorSecondGain(low)
          )
        }
      )
    )
    fc.assert(
      fc.property(anyNumber, (dread) => {
        expect(finiteIn(minorSecondGain(dread), 0, 0.6)).toBe(true)
      })
    )
  })
})

describe("DREAD_TUNING", () => {
  const numbers = (value: unknown): number[] =>
    typeof value === "number"
      ? [value]
      : value && typeof value === "object"
        ? Object.values(value).flatMap(numbers)
        : []

  it("holds only finite numbers", () => {
    for (const n of numbers(DREAD_TUNING)) expect(Number.isFinite(n)).toBe(true)
  })
  it("is frozen", () => {
    expect(Object.isFrozen(DREAD_TUNING)).toBe(true)
    expect(Object.isFrozen(DREAD_TUNING.whisper)).toBe(true)
  })
  it("keeps ranges ordered, peaks under the cap and frequencies in band", () => {
    const t = DREAD_TUNING
    expect(t.safety.EVENT_PEAK_CAP).toBeLessThanOrEqual(0.6)
    expect(t.safety.ATTACK_MS_MIN).toBeGreaterThanOrEqual(5)
    expect(t.safety.MIN_RELEASE_MS).toBeGreaterThanOrEqual(5)
    expect(t.safety.DREAD_EVENT_MIN_GAP_MS).toBeGreaterThan(0)
    for (const peak of [
      t.whisper.WHISPER_PEAK_MIN,
      t.whisper.WHISPER_PEAK_MAX,
      t.riser.RISER_PEAK,
      t.impact.IMPACT_PEAK,
      t.woodCreak.WOOD_CREAK_PEAK,
      t.goodbye.TOLL_PEAK,
      t.drone.MINOR_SECOND_GAIN_MAX,
    ]) {
      expect(peak).toBeGreaterThan(0)
      expect(peak).toBeLessThanOrEqual(t.safety.EVENT_PEAK_CAP)
    }
    expect(t.impact.IMPACT_PEAK).toBeLessThanOrEqual(0.55)
    expect(t.goodbye.TOLL_PEAK).toBeLessThanOrEqual(0.55)
    expect(t.whisper.WHISPER_PEAK_MIN).toBeLessThanOrEqual(
      t.whisper.WHISPER_PEAK_MAX
    )
    expect(t.whisper.WHISPER_DURATION_MS_MIN).toBeLessThanOrEqual(
      t.whisper.WHISPER_DURATION_MS_MAX
    )
    expect(t.whisper.WHISPER_SYLLABLE_HZ_MIN).toBeLessThanOrEqual(
      t.whisper.WHISPER_SYLLABLE_HZ_MAX
    )
    expect(t.whisper.WHISPER_FORMANT_Q_MIN).toBeLessThanOrEqual(
      t.whisper.WHISPER_FORMANT_Q_MAX
    )
    expect(t.whisper.WHISPER_MEAN_GAP_MS_FREQUENT).toBeLessThanOrEqual(
      t.whisper.WHISPER_MEAN_GAP_MS_RARE
    )
    expect(t.woodCreak.WOOD_CREAK_MEAN_GAP_MS_FREQUENT).toBeLessThanOrEqual(
      t.woodCreak.WOOD_CREAK_MEAN_GAP_MS_RARE
    )
    expect(t.woodCreak.WOOD_CREAK_MS_MIN).toBeLessThanOrEqual(
      t.woodCreak.WOOD_CREAK_MS_MAX
    )
    expect(t.whisper.WHISPER_PAN_MAX).toBeLessThanOrEqual(0.9)
    expect(t.riser.RISER_MIN_MS).toBeLessThanOrEqual(t.riser.RISER_MAX_MS)
    expect(t.drone.DRONE_BASE_HZ).toBeGreaterThanOrEqual(50)
    expect(
      t.drone.DRONE_BASE_HZ + t.drone.DRONE_BEAT_HZ_MAX
    ).toBeLessThanOrEqual(60)
    expect(
      t.goodbye.TOLL_FUNDAMENTAL_WEIGHT + sum(t.goodbye.TOLL_PARTIAL_WEIGHTS)
    ).toBeLessThanOrEqual(1)
    expect(t.goodbye.TOLL_PARTIAL_RATIOS).toHaveLength(
      t.goodbye.TOLL_PARTIAL_WEIGHTS.length
    )
    expect(t.goodbye.TAPE_STOP_END_RATIO).toBeGreaterThan(0)
    expect(t.goodbye.TAPE_STOP_END_RATIO).toBeLessThan(1)
    expect(t.impact.IMPACT_ATTACK_MS).toBeGreaterThanOrEqual(5)
    expect(t.goodbye.TOLL_ATTACK_MS).toBeGreaterThanOrEqual(5)
    for (const vowel of t.whisper.WHISPER_VOWELS) {
      expect(vowel).toHaveLength(3)
      for (const hz of vowel) expect(hz).toBeLessThan(10000)
    }
  })
  function sum(values: readonly number[]) {
    return values.reduce((a, b) => a + b, 0)
  }
})

describe("planners", () => {
  it("whisperPlan stays inside its ranges for any dread and seed", () => {
    fc.assert(
      fc.property(anyNumber, seed, (dread, s) => {
        const plan = whisperPlan(dread, createSeededRandom(s))
        expect([2, 3]).toContain(plan.formants.length)
        for (const f of plan.formants) {
          expect(finiteIn(f.hz, 1, 9999)).toBe(true)
          expect(finiteIn(f.q, 8, 14)).toBe(true)
        }
        expect(finiteIn(plan.syllableHz, 3, 7)).toBe(true)
        expect(finiteIn(plan.durationMs, 700, 1900)).toBe(true)
        expect(finiteIn(plan.pan, -0.9, 0.9)).toBe(true)
        expect(finiteIn(plan.peak, 0.12, 0.3)).toBe(true)
        expect(Number.isInteger(plan.syllables)).toBe(true)
        expect(plan.syllables).toBeGreaterThanOrEqual(2)
      })
    )
  })
  it("whisperPlan survives a broken random source", () => {
    for (const bad of [() => NaN, () => Infinity, () => -3, () => 7]) {
      const plan = whisperPlan(0.5, bad)
      expect(finiteIn(plan.pan, -0.9, 0.9)).toBe(true)
      expect(finiteIn(plan.durationMs, 700, 1900)).toBe(true)
    }
  })
  it("woodCreakPlan stays inside its ranges", () => {
    fc.assert(
      fc.property(anyNumber, seed, (dread, s) => {
        const plan = woodCreakPlan(dread, createSeededRandom(s))
        expect(finiteIn(plan.durationMs, 600, 1400)).toBe(true)
        expect(finiteIn(plan.pan, -0.6, 0.6)).toBe(true)
        expect(finiteIn(plan.peak, 0.15, 0.3)).toBe(true)
        expect(finiteIn(plan.detuneCents, -12, 12)).toBe(true)
      })
    )
  })
  it("riserPlan is finite for any length and dread, peaks at the planned landing", () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, (ms, dread) => {
        const plan = riserPlan(ms, dread)
        expect(finiteIn(plan.riseMs, 300, 12000)).toBe(true)
        expect(plan.voiceMs).toBeGreaterThan(plan.riseMs)
        expect(plan.riseMs / plan.voiceMs).toBeCloseTo(0.75, 10)
        expect(finiteIn(plan.peak, 0.175, 0.35)).toBe(true)
        expect(plan.startHz).toBe(180)
        expect(plan.endHz).toBe(2400)
      })
    )
    expect(riserPlan(3000, 1).riseMs).toBe(3000)
    expect(riserPlan(NaN, 1).riseMs).toBe(4000)
    expect(riserPlan(-5, 1).riseMs).toBe(4000)
  })
  it("impactPlan and tollPlan respect the 0.55 ceiling and the 5 ms attack", () => {
    fc.assert(
      fc.property(anyNumber, (dread) => {
        const plan = impactPlan(dread)
        expect(finiteIn(plan.peak, 0.22, 0.55)).toBe(true)
        expect(plan.startHz).toBe(70)
        expect(plan.endHz).toBe(38)
        expect(plan.attackMs).toBeGreaterThanOrEqual(5)
      })
    )
    const toll = tollPlan()
    expect(toll.fundamentalHz).toBe(73.4)
    expect(toll.partials.map((p) => Math.round(p.hz * 10) / 10)).toEqual([
      146.8, 202.6, 396.4,
    ])
    expect(toll.peak).toBeLessThanOrEqual(0.55)
    expect(toll.attackMs).toBeGreaterThanOrEqual(5)
    expect(toll.decayMs).toBe(3500)
    expect(tapeStopPlan()).toEqual({ durationMs: 2500, endRatio: 0.25 })
  })
})

describe("planDreadEvents", () => {
  /** Runs the planner once a second for `minutes` at a fixed dread. */
  function simulate(dread: number, s: number, minutes: number) {
    const random = createSeededRandom(s)
    let state: DreadPlannerState = initialPlannerState()
    const events: { kind: string; atMs: number }[] = []
    for (let nowMs = 0; nowMs < minutes * 60_000; nowMs += 1000) {
      const out = planDreadEvents(state, { dread, nowMs, tickMs: 1000 }, random)
      state = out.state
      expect(out.events.length).toBeLessThanOrEqual(1)
      for (const e of out.events) events.push({ kind: e.kind, atMs: e.atMs })
    }
    return events
  }

  it("never plans two events closer than 1500 ms, a whisper within 2500 ms or a creak within 6000 ms of its own kind", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true }),
        seed,
        (dread, s) => {
          const events = simulate(dread, s, 30)
          for (let i = 1; i < events.length; i++) {
            expect(events[i].atMs - events[i - 1].atMs).toBeGreaterThanOrEqual(
              1500
            )
          }
          for (const [kind, gap] of [
            ["whisper", 2500],
            ["woodCreak", 6000],
          ] as const) {
            const own = events.filter((e) => e.kind === kind)
            for (let i = 1; i < own.length; i++) {
              expect(own[i].atMs - own[i - 1].atMs).toBeGreaterThanOrEqual(gap)
            }
          }
        }
      ),
      { numRuns: 30 }
    )
  })
  it("plans nothing below the onsets, at dread 0 included", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.0999, noNaN: true }),
        seed,
        (dread, s) => {
          expect(simulate(dread, s, 60)).toHaveLength(0)
        }
      ),
      { numRuns: 20 }
    )
    expect(eventMeanGapMs("whisper", 0.099)).toBeNull()
    expect(eventMeanGapMs("woodCreak", 0.149)).toBeNull()
    expect(eventMeanGapMs("whisper", 1)).toBe(7000)
    expect(eventMeanGapMs("woodCreak", 1)).toBe(14000)
    expect(eventMeanGapMs("whisper", 0.1)).toBe(45000)
  })
  it("wood creaks start only from dread 0.15", () => {
    const events = simulate(0.12, 3, 120)
    expect(events.every((e) => e.kind === "whisper")).toBe(true)
  })
  it("plans more events at dread 1 than at dread 0.2, over many seeds", () => {
    let thin = 0
    let thick = 0
    for (let s = 1; s <= 20; s++) {
      thin += simulate(0.2, s, 20).length
      thick += simulate(1, s, 20).length
    }
    expect(thick).toBeGreaterThan(thin * 2)
    expect(thin).toBeGreaterThan(0)
  })
  it("is deterministic for a seed", () => {
    expect(simulate(0.8, 99, 10)).toEqual(simulate(0.8, 99, 10))
  })
  it("plans nothing and keeps the state for non-finite input", () => {
    const state = initialPlannerState()
    const random = createSeededRandom(1)
    for (const input of [
      { dread: NaN, nowMs: 5000, tickMs: 1000 },
      { dread: 1, nowMs: Infinity, tickMs: 1000 },
      { dread: 1, nowMs: NaN, tickMs: 1000 },
      { dread: 1, nowMs: 5000, tickMs: 0 },
      { dread: 1, nowMs: 5000, tickMs: -1 },
      { dread: 1, nowMs: 5000, tickMs: NaN },
    ]) {
      const out = planDreadEvents(state, input, random)
      expect(out.events).toEqual([])
      expect(out.state).toBe(state)
    }
  })
})
