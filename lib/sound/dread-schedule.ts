/**
 * Pure planners for the dread soundscape. Each takes an injected
 * `random: () => number` (and an explicit time where it needs one), returns
 * plain data and reads no clock, timer or DOM, like `scrapeSchedule`. Every
 * value is finite and inside the ranges of DREAD_TUNING for any input,
 * including NaN and Infinity.
 */
import { DREAD_TUNING } from "@/lib/sound/dread-tuning"
import { eventMeanGapMs, type DreadEventKind } from "@/lib/sound/mapping"

const { safety, whisper, riser, impact, woodCreak, goodbye } = DREAD_TUNING

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(value, 0), 1)
}

/** A random number in [0, 1), whatever the generator returns. */
function unit(random: () => number): number {
  const value = random()
  if (!Number.isFinite(value)) return 0.5
  return Math.min(Math.max(value, 0), 0.999999)
}

function between(low: number, high: number, random: () => number): number {
  return low + (high - low) * unit(random)
}

function lerp(low: number, high: number, t: number): number {
  return low + (high - low) * clamp01(t)
}

/** Keeps a frequency positive and under the guard. */
function hz(value: number): number {
  const safe = Number.isFinite(value) ? value : 1
  return Math.min(Math.max(safe, 1), safety.SAMPLE_NYQUIST_GUARD_HZ - 1)
}

function capPeak(peak: number): number {
  const safe = Number.isFinite(peak) ? peak : 0
  return Math.min(Math.max(safe, 0), safety.EVENT_PEAK_CAP)
}

// ---- Whisper ---------------------------------------------------------------

export interface Formant {
  hz: number
  q: number
}

export interface WhisperPlan {
  /** Two or three band-pass formants. */
  formants: Formant[]
  /** Syllable rate in Hz (amplitude modulation). */
  syllableHz: number
  /** Number of syllables inside the whisper. */
  syllables: number
  durationMs: number
  /** Stereo position, within plus or minus WHISPER_PAN_MAX. */
  pan: number
  /** Envelope peak, at most WHISPER_PEAK_MAX. */
  peak: number
}

export function whisperPlan(dread: number, random: () => number): WhisperPlan {
  const vowel =
    whisper.WHISPER_VOWELS[
      Math.floor(unit(random) * whisper.WHISPER_VOWELS.length)
    ]
  const count = unit(random) < 0.5 ? 2 : 3
  const formants = vowel.slice(0, count).map((centre) => ({
    hz: hz(centre),
    q: between(
      whisper.WHISPER_FORMANT_Q_MIN,
      whisper.WHISPER_FORMANT_Q_MAX,
      random
    ),
  }))
  const syllableHz = between(
    whisper.WHISPER_SYLLABLE_HZ_MIN,
    whisper.WHISPER_SYLLABLE_HZ_MAX,
    random
  )
  const durationMs = between(
    whisper.WHISPER_DURATION_MS_MIN,
    whisper.WHISPER_DURATION_MS_MAX,
    random
  )
  const pan = (unit(random) * 2 - 1) * whisper.WHISPER_PAN_MAX
  return {
    formants,
    syllableHz,
    syllables: Math.max(2, Math.round((durationMs / 1000) * syllableHz)),
    durationMs,
    pan,
    peak: capPeak(
      lerp(whisper.WHISPER_PEAK_MIN, whisper.WHISPER_PEAK_MAX, dread)
    ),
  }
}

// ---- Wood creak ------------------------------------------------------------

export interface WoodCreakPlan {
  durationMs: number
  pan: number
  peak: number
  detuneCents: number
}

export function woodCreakPlan(
  dread: number,
  random: () => number
): WoodCreakPlan {
  return {
    durationMs: between(
      woodCreak.WOOD_CREAK_MS_MIN,
      woodCreak.WOOD_CREAK_MS_MAX,
      random
    ),
    pan: (unit(random) * 2 - 1) * woodCreak.WOOD_CREAK_PAN_MAX,
    peak: capPeak(woodCreak.WOOD_CREAK_PEAK * lerp(0.5, 1, dread)),
    detuneCents: (unit(random) * 2 - 1) * woodCreak.WOOD_CREAK_DETUNE_CENTS,
  }
}

// ---- Riser and impact ------------------------------------------------------

export interface RiserPlan {
  /** Time from the start to the landing, where the riser peaks, in ms. */
  riseMs: number
  /** Whole voice length: the rise plus a safety fade-out, in ms. */
  voiceMs: number
  startHz: number
  endHz: number
  peak: number
}

export function riserPlan(durationMs: number, dread: number): RiserPlan {
  const planned = Number.isFinite(durationMs) && durationMs > 0
  const riseMs = Math.min(
    Math.max(
      planned ? durationMs : riser.RISER_FALLBACK_MS,
      riser.RISER_MIN_MS
    ),
    riser.RISER_MAX_MS
  )
  return {
    riseMs,
    voiceMs: riseMs / riser.RISER_PEAK_AT_FRACTION,
    startHz: hz(riser.RISER_HZ_START),
    endHz: hz(riser.RISER_HZ_END),
    peak: capPeak(riser.RISER_PEAK * lerp(riser.RISER_DREAD_FLOOR, 1, dread)),
  }
}

export interface ImpactPlan {
  startHz: number
  endHz: number
  peak: number
  bodyLowpassHz: number
  bodyWeight: number
  attackMs: number
  decayMs: number
}

export function impactPlan(dread: number): ImpactPlan {
  return {
    startHz: hz(impact.IMPACT_HZ_START),
    endHz: hz(impact.IMPACT_HZ_END),
    peak: capPeak(
      impact.IMPACT_PEAK * lerp(impact.IMPACT_DREAD_FLOOR, 1, dread)
    ),
    bodyLowpassHz: hz(impact.IMPACT_BODY_LOWPASS_HZ),
    bodyWeight: clamp01(impact.IMPACT_BODY_WEIGHT),
    attackMs: Math.max(impact.IMPACT_ATTACK_MS, safety.ATTACK_MS_MIN),
    decayMs: impact.IMPACT_DECAY_MS,
  }
}

// ---- GOODBYE ---------------------------------------------------------------

export interface TapeStopPlan {
  durationMs: number
  /** Final pitch as a share of the starting pitch. */
  endRatio: number
}

export function tapeStopPlan(): TapeStopPlan {
  return {
    durationMs: goodbye.TAPE_STOP_MS,
    endRatio: goodbye.TAPE_STOP_END_RATIO,
  }
}

export interface TollPlan {
  fundamentalHz: number
  fundamentalWeight: number
  partials: { hz: number; weight: number }[]
  attackMs: number
  decayMs: number
  peak: number
}

export function tollPlan(): TollPlan {
  return {
    fundamentalHz: hz(goodbye.TOLL_HZ),
    fundamentalWeight: goodbye.TOLL_FUNDAMENTAL_WEIGHT,
    partials: goodbye.TOLL_PARTIAL_RATIOS.map((ratio, i) => ({
      hz: hz(goodbye.TOLL_HZ * ratio),
      weight: goodbye.TOLL_PARTIAL_WEIGHTS[i],
    })),
    attackMs: Math.max(goodbye.TOLL_ATTACK_MS, safety.ATTACK_MS_MIN),
    decayMs: goodbye.TOLL_DECAY_MS,
    peak: capPeak(goodbye.TOLL_PEAK),
  }
}

// ---- Random event planner --------------------------------------------------

export interface DreadPlannerState {
  /** Time of the last event of any kind, in ms (-Infinity for none). */
  lastAnyAtMs: number
  lastByKindAtMs: Readonly<Record<DreadEventKind, number>>
}

export function initialPlannerState(): DreadPlannerState {
  return {
    lastAnyAtMs: -Infinity,
    lastByKindAtMs: { whisper: -Infinity, woodCreak: -Infinity },
  }
}

export type DreadEventPlan =
  | { kind: "whisper"; atMs: number; plan: WhisperPlan }
  | { kind: "woodCreak"; atMs: number; plan: WoodCreakPlan }

export interface DreadPlannerInput {
  dread: number
  nowMs: number
  tickMs: number
}

const KIND_ORDER: readonly DreadEventKind[] = ["whisper", "woodCreak"]

const MIN_GAP_MS: Readonly<Record<DreadEventKind, number>> = {
  whisper: whisper.WHISPER_MIN_GAP_MS,
  woodCreak: woodCreak.WOOD_CREAK_MIN_GAP_MS,
}

/**
 * One planner step. At most one event per step. A kind is skipped below its
 * onset, inside its own minimum gap, or inside the gap shared by all kinds.
 * Non-finite input plans nothing and returns the same state.
 */
export function planDreadEvents(
  state: DreadPlannerState,
  input: DreadPlannerInput,
  random: () => number
): { events: DreadEventPlan[]; state: DreadPlannerState } {
  const { dread, nowMs, tickMs } = input
  if (
    !Number.isFinite(dread) ||
    !Number.isFinite(nowMs) ||
    !Number.isFinite(tickMs) ||
    tickMs <= 0
  ) {
    return { events: [], state }
  }
  if (nowMs - state.lastAnyAtMs < safety.DREAD_EVENT_MIN_GAP_MS) {
    return { events: [], state }
  }
  const d = clamp01(dread)
  for (const kind of KIND_ORDER) {
    const meanGap = eventMeanGapMs(kind, d)
    if (meanGap === null || !(meanGap > 0)) continue
    if (nowMs - state.lastByKindAtMs[kind] < MIN_GAP_MS[kind]) continue
    const probability = 1 - Math.exp(-tickMs / meanGap)
    if (unit(random) >= probability) continue
    const next: DreadPlannerState = {
      lastAnyAtMs: nowMs,
      lastByKindAtMs: { ...state.lastByKindAtMs, [kind]: nowMs },
    }
    const event: DreadEventPlan =
      kind === "whisper"
        ? { kind, atMs: nowMs, plan: whisperPlan(d, random) }
        : { kind, atMs: nowMs, plan: woodCreakPlan(d, random) }
    return { events: [event], state: next }
  }
  return { events: [], state }
}
