import { clampVeil } from "@/lib/board/atmosphere"
import { BOARD_WIDTH } from "@/lib/board/layout"
import { DREAD_TUNING } from "@/lib/sound/dread-tuning"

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

// ---- Planchette scrape and stereo position (pure) ---------------------------

/** Widest stereo pan for a slide, at the board's left and right edges. */
export const PAN_MAX = 0.8
/** Board units per millisecond that map to the top of the scrape band. */
export const SCRAPE_SPEED_MAX = 0.1
/** Speed used when a slide has no distance (board units per millisecond). */
export const DEFAULT_SLIDE_SPEED = 0.04
export const SCRAPE_CENTRE_HZ_MIN = 300
export const SCRAPE_CENTRE_HZ_MAX = 1800
/** Stick-slip segment lengths in milliseconds. */
export const SCRAPE_SEGMENT_MS_MIN = 25
export const SCRAPE_SEGMENT_MS_MAX = 90
/** Level ranges (0 to 1) for the sticking and slipping segments. */
export const SCRAPE_STICK_LEVEL_MIN = 0.1
export const SCRAPE_STICK_LEVEL_MAX = 0.35
export const SCRAPE_SLIP_LEVEL_MIN = 0.65
export const SCRAPE_SLIP_LEVEL_MAX = 1
/** Chance that a segment slips instead of sticks. */
export const SCRAPE_SLIP_PROBABILITY = 0.5
const SCRAPE_MAX_STEPS = 200

/** Pan for a board x position (0 to BOARD_WIDTH): -PAN_MAX to PAN_MAX. */
export function panForBoardX(x: number): number {
  if (Number.isNaN(x)) return 0
  const clamped = Math.min(Math.max(x, 0), BOARD_WIDTH)
  // Each step is monotone, so floating-point rounding cannot reverse the order.
  return PAN_MAX * ((2 * clamped - BOARD_WIDTH) / BOARD_WIDTH)
}

/** Board units per millisecond; the default when the input is unusable. */
export function slideSpeed(
  distance: number | undefined,
  durationMs: number
): number {
  if (
    distance === undefined ||
    !Number.isFinite(distance) ||
    distance < 0 ||
    !(durationMs > 0)
  ) {
    return DEFAULT_SLIDE_SPEED
  }
  return distance / durationMs
}

/** Band-pass centre for a planchette speed. NaN and negatives give the floor. */
export function scrapeCentreHz(speed: number): number {
  const unit = Number.isFinite(speed)
    ? Math.min(Math.max(speed / SCRAPE_SPEED_MAX, 0), 1)
    : speed === Infinity
      ? 1
      : 0
  return (
    SCRAPE_CENTRE_HZ_MIN + (SCRAPE_CENTRE_HZ_MAX - SCRAPE_CENTRE_HZ_MIN) * unit
  )
}

/** Small deterministic generator (mulberry32) for tests and fixed seeds. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface ScrapeStep {
  /** Start of the segment, from 0 up to but not including the duration. */
  atMs: number
  /** Amplitude factor from 0 to 1. */
  level: number
  /** Band-pass centre, from SCRAPE_CENTRE_HZ_MIN to SCRAPE_CENTRE_HZ_MAX. */
  centreHz: number
}

/**
 * Stick-slip friction for one glide: irregular segments that alternate between
 * low "stick" and high "slip" levels, with a centre frequency that follows a
 * bell-shaped speed profile whose mean is `averageSpeed`. All randomness comes
 * from `random`, so the same generator state gives the same schedule.
 */
export function scrapeSchedule(
  durationMs: number,
  averageSpeed: number,
  random: () => number
): ScrapeStep[] {
  if (!(durationMs > 0) || !Number.isFinite(durationMs)) return []
  const peakSpeed = (Math.max(averageSpeed, 0) * Math.PI) / 2
  const steps: ScrapeStep[] = []
  let at = 0
  while (at < durationMs && steps.length < SCRAPE_MAX_STEPS) {
    const slip = random() < SCRAPE_SLIP_PROBABILITY
    const [low, high] = slip
      ? [SCRAPE_SLIP_LEVEL_MIN, SCRAPE_SLIP_LEVEL_MAX]
      : [SCRAPE_STICK_LEVEL_MIN, SCRAPE_STICK_LEVEL_MAX]
    steps.push({
      atMs: at,
      level: low + (high - low) * random(),
      centreHz: scrapeCentreHz(
        peakSpeed * Math.sin(Math.PI * (at / durationMs))
      ),
    })
    at +=
      SCRAPE_SEGMENT_MS_MIN +
      (SCRAPE_SEGMENT_MS_MAX - SCRAPE_SEGMENT_MS_MIN) * random()
  }
  return steps
}

// ---- Dread (pure) ------------------------------------------------------------
// Every constant is in DREAD_TUNING (lib/sound/dread-tuning.ts).

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(value, 0), 1)
}

/**
 * Dread from 0 (veil 100) to 1 (veil 0). Pure and monotone: a thinner veil
 * never lowers it. `NaN` counts as a full veil, as in `soundMapping`. Other
 * values go through `clampVeil`, so the result is always finite in [0, 1].
 */
export function dreadFromVeil(veilThickness: number): number {
  const veil = clampVeil(Number.isNaN(veilThickness) ? 100 : veilThickness)
  const linear = (100 - veil) / 100
  return clamp01(linear ** DREAD_TUNING.curve.DREAD_CURVE_EXPONENT)
}

/** Beat rate of the two main drone oscillators, in Hz. */
export function droneBeatHz(dread: number): number {
  const { DRONE_BEAT_HZ_MIN, DRONE_BEAT_HZ_MAX } = DREAD_TUNING.drone
  return (
    DRONE_BEAT_HZ_MIN + (DRONE_BEAT_HZ_MAX - DRONE_BEAT_HZ_MIN) * clamp01(dread)
  )
}

/** A minor second is one equal-tempered semitone. */
const MINOR_SECOND_RATIO = 2 ** (1 / 12)

export interface DroneFrequencies {
  lowHz: number
  highHz: number
  minorSecondHz: number
}

/** Frequencies of the three drone oscillators, all within 50 to 60 Hz. */
export function droneFrequencies(dread: number): DroneFrequencies {
  const base = DREAD_TUNING.drone.DRONE_BASE_HZ
  return {
    lowHz: base,
    highHz: base + droneBeatHz(dread),
    minorSecondHz: base * MINOR_SECOND_RATIO,
  }
}

/** 0 up to MINOR_SECOND_ONSET_DREAD, then linear to MINOR_SECOND_GAIN_MAX. */
export function minorSecondGain(dread: number): number {
  const { MINOR_SECOND_ONSET_DREAD, MINOR_SECOND_GAIN_MAX } = DREAD_TUNING.drone
  const d = clamp01(dread)
  if (d <= MINOR_SECOND_ONSET_DREAD) return 0
  return (
    MINOR_SECOND_GAIN_MAX *
    ((d - MINOR_SECOND_ONSET_DREAD) / (1 - MINOR_SECOND_ONSET_DREAD))
  )
}

export type DreadEventKind = "whisper" | "woodCreak"

/**
 * Mean gap in ms between random events of one kind: null below the kind's
 * onset, else linear from the rare gap to the frequent gap.
 */
export function eventMeanGapMs(
  kind: DreadEventKind,
  dread: number
): number | null {
  const d = clamp01(dread)
  const { whisper, woodCreak } = DREAD_TUNING
  const [onset, rare, frequent] =
    kind === "whisper"
      ? [
          whisper.WHISPER_ONSET_DREAD,
          whisper.WHISPER_MEAN_GAP_MS_RARE,
          whisper.WHISPER_MEAN_GAP_MS_FREQUENT,
        ]
      : [
          woodCreak.WOOD_CREAK_ONSET_DREAD,
          woodCreak.WOOD_CREAK_MEAN_GAP_MS_RARE,
          woodCreak.WOOD_CREAK_MEAN_GAP_MS_FREQUENT,
        ]
  if (d < onset) return null
  const t = onset >= 1 ? 1 : (d - onset) / (1 - onset)
  return rare + (frequent - rare) * t
}
