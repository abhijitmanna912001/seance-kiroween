import { clampVeil } from "@/lib/board/atmosphere"

/** Master_Gain_Cap. Master gain never exceeds this. */
export const MASTER_GAIN_CAP = 0.3
/** Fade_Time in milliseconds. */
export const FADE_TIME_MS = 400
/** Veil thickness at or below which the heartbeat starts. */
export const HEARTBEAT_ONSET = 20
export const HEARTBEAT_BPM_AT_ONSET = 60
export const HEARTBEAT_BPM_MAX = 110
export const DRONE_GAIN_MIN = 0
export const DRONE_GAIN_MAX = 1
export const WIND_FREQ_MIN_HZ = 100
export const WIND_FREQ_MAX_HZ = 8000
/** Veil thresholds that trigger a creak when crossed downward. */
export const VEIL_CROSSING_THRESHOLDS = [50, 20] as const

export interface SoundMappingResult {
  /** DRONE_GAIN_MIN..DRONE_GAIN_MAX. Rises as the veil thins. */
  droneGain: number
  /** WIND_FREQ_MIN_HZ..WIND_FREQ_MAX_HZ. Falls as the veil thins. */
  windFilterFrequencyHz: number
  /** 0 above HEARTBEAT_ONSET, then HEARTBEAT_BPM_AT_ONSET..HEARTBEAT_BPM_MAX. */
  heartbeatBpm: number
}

/** Pure. Accepts any number. NaN is treated as a full veil (100). */
export function soundMapping(veilThickness: number): SoundMappingResult {
  const veil = clampVeil(Number.isNaN(veilThickness) ? 100 : veilThickness)
  const thinness = 1 - veil / 100

  const droneGain =
    DRONE_GAIN_MIN + (DRONE_GAIN_MAX - DRONE_GAIN_MIN) * thinness
  const windFilterFrequencyHz =
    WIND_FREQ_MIN_HZ + (WIND_FREQ_MAX_HZ - WIND_FREQ_MIN_HZ) * (1 - thinness)
  const heartbeatBpm =
    veil > HEARTBEAT_ONSET
      ? 0
      : HEARTBEAT_BPM_AT_ONSET +
        ((HEARTBEAT_BPM_MAX - HEARTBEAT_BPM_AT_ONSET) *
          (HEARTBEAT_ONSET - veil)) /
          HEARTBEAT_ONSET

  return { droneGain, windFilterFrequencyHz, heartbeatBpm }
}

/**
 * Pure. Thresholds crossed moving from `previous` to `next`
 * (previous > threshold >= next), in the order they are crossed.
 * Empty for a rise or when nothing is crossed.
 */
export function veilCrossings(previous: number, next: number): number[] {
  if (!(next <= previous)) return []
  return VEIL_CROSSING_THRESHOLDS.filter((t) => previous > t && t >= next)
}
