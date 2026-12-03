import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { clampVeil } from "@/lib/board/atmosphere"
import {
  DRONE_GAIN_MAX,
  DRONE_GAIN_MIN,
  HEARTBEAT_BPM_AT_ONSET,
  HEARTBEAT_BPM_MAX,
  WIND_FREQ_MAX_HZ,
  WIND_FREQ_MIN_HZ,
  soundMapping,
} from "@/lib/sound/mapping"

/** Any double, including NaN, +/-Infinity, -0 and extreme magnitudes. */
const anyDouble = fc.double({ noNaN: false, noDefaultInfinity: false })

/**
 * Ordered pair `[a, b]` with `a <= b`, both finite (no NaN, no infinities).
 * Infinities are excluded from pairwise properties because clampVeil maps
 * every non-finite value, including +Infinity, to 0. That makes
 * soundMapping(+Infinity) equal soundMapping(0), which breaks monotonicity
 * against any finite input. Shared by the monotonicity properties.
 */
const finitePair = fc
  .tuple(
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    fc.double({ noNaN: true, noDefaultInfinity: true })
  )
  .map(([x, y]): [number, number] => (x <= y ? [x, y] : [y, x]))

describe("sound mapping properties", () => {
  // Feature: seance-sound-design, Property 1: Sound_Mapping totality
  // **Validates: Requirements 4.5, 6.7, 13.2, 13.4**
  it("Property 1: soundMapping returns finite values for every double", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          anyDouble,
          fc.constantFrom(
            Number.NaN,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY
          )
        ),
        (v) => {
          const r = soundMapping(v)
          return (
            Number.isFinite(r.droneGain) &&
            Number.isFinite(r.windFilterFrequencyHz) &&
            Number.isFinite(r.heartbeatBpm)
          )
        }
      ),
      { numRuns: 200 }
    )
  })

  // Feature: seance-sound-design, Property 2: Sound_Mapping bounds
  // **Validates: Requirements 4.5, 6.7, 13.4**
  it("Property 2: soundMapping outputs stay within their bounds", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          anyDouble,
          fc.constantFrom(
            Number.NaN,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY
          )
        ),
        (v) => {
          const r = soundMapping(v)
          return (
            r.droneGain >= DRONE_GAIN_MIN &&
            r.droneGain <= DRONE_GAIN_MAX &&
            r.windFilterFrequencyHz >= WIND_FREQ_MIN_HZ &&
            r.windFilterFrequencyHz <= WIND_FREQ_MAX_HZ &&
            r.heartbeatBpm >= 0 &&
            r.heartbeatBpm <= HEARTBEAT_BPM_MAX
          )
        }
      ),
      { numRuns: 200 }
    )
  })

  // Feature: seance-sound-design, Property 3: Drone_Gain monotonicity
  // **Validates: Requirements 4.3, 13.5**
  it("Property 3: droneGain does not increase as veilThickness rises", () => {
    fc.assert(
      fc.property(finitePair, ([a, b]) => {
        return soundMapping(a).droneGain >= soundMapping(b).droneGain
      }),
      { numRuns: 200 }
    )
  })

  // Feature: seance-sound-design, Property 4: Wind_Filter_Frequency monotonicity
  // **Validates: Requirements 4.4, 13.6**
  it("Property 4: windFilterFrequencyHz does not decrease as veilThickness rises", () => {
    fc.assert(
      fc.property(finitePair, ([a, b]) => {
        return (
          soundMapping(a).windFilterFrequencyHz <=
          soundMapping(b).windFilterFrequencyHz
        )
      }),
      { numRuns: 200 }
    )
  })

  // Feature: seance-sound-design, Property 5: Heartbeat_Rate monotonicity and anchors
  // **Validates: Requirements 6.6, 6.7, 13.7, 13.9**
  it("Property 5: heartbeatBpm does not decrease as veilThickness falls", () => {
    fc.assert(
      fc.property(finitePair, ([a, b]) => {
        return soundMapping(a).heartbeatBpm >= soundMapping(b).heartbeatBpm
      }),
      { numRuns: 200 }
    )
  })

  it("Property 5: heartbeatBpm follows the linear formula for veil in [0, 20]", () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 20, noNaN: true }), (v) => {
        const expected =
          HEARTBEAT_BPM_AT_ONSET +
          ((HEARTBEAT_BPM_MAX - HEARTBEAT_BPM_AT_ONSET) * (20 - v)) / 20
        expect(soundMapping(v).heartbeatBpm).toBeCloseTo(expected, 6)
      }),
      { numRuns: 200 }
    )
  })

  it("Property 5: heartbeatBpm is 0 for veil above 20", () => {
    fc.assert(
      fc.property(
        fc.double({
          min: 20,
          max: 1e6,
          noNaN: true,
          minExcluded: true,
        }),
        (v) => {
          expect(soundMapping(v).heartbeatBpm).toBe(0)
        }
      ),
      { numRuns: 200 }
    )
  })

  // Feature: seance-sound-design, Property 6: Sound_Mapping agrees with clampVeil
  // **Validates: Requirements 13.8**
  it("Property 6: soundMapping(v) equals soundMapping(clampVeil(v))", () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true }), (v) => {
        expect(soundMapping(v)).toEqual(soundMapping(clampVeil(v)))
      }),
      { numRuns: 200 }
    )
  })
})
