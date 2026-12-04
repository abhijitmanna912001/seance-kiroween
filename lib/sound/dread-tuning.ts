/**
 * Dread_Tuning: every number of the dread soundscape that could be adjusted
 * by ear lives in this one block. The mapping (lib/sound/mapping.ts), the pure
 * planners (lib/sound/dread-schedule.ts) and the engine (lib/sound/engine.ts)
 * import from here and hold no tuning literals of their own.
 *
 * These are starting values chosen by reasoning, not by listening. Gains are
 * peaks on a layer's own envelope, before the master gain (capped at 0.3 in
 * lib/sound/mapping.ts) and before the limiter.
 *
 * Ask for changes by name, for example "whispers rarer": raise
 * WHISPER_MEAN_GAP_MS_RARE and WHISPER_MEAN_GAP_MS_FREQUENT.
 */

/** How the veil maps to dread, and how often the random-event loop runs. */
const curve = Object.freeze({
  /** dread = ((100 - veil) / 100) ** this. 1 is linear; above 1 the fear arrives late. */
  DREAD_CURVE_EXPONENT: 1,
  /** Milliseconds between looks at the random-event planner. */
  DREAD_TICK_MS: 1000,
})

/** Limits every layer must respect. */
const safety = Object.freeze({
  /** No scheduled gain of any dread sound goes above this (before master). */
  EVENT_PEAK_CAP: 0.6,
  /** Shortest fade-in of any dread envelope, in ms. Prevents clicks. */
  ATTACK_MS_MIN: 5,
  /** Shortest release of any dread voice, in ms. */
  MIN_RELEASE_MS: 5,
  /** Minimum time between any two random dread events, in ms. */
  DREAD_EVENT_MIN_GAP_MS: 1500,
  /** Every frequency stays below this, in Hz. */
  SAMPLE_NYQUIST_GUARD_HZ: 10000,
})

/** Layer (a): two detuned sub oscillators and a minor second above them. */
const drone = Object.freeze({
  /** Low oscillator, in Hz. Must stay within 50 to 60 Hz. */
  DRONE_BASE_HZ: 55,
  /** Beat rate between the two main oscillators at dread 0, in Hz. Lower is slower. */
  DRONE_BEAT_HZ_MIN: 0.25,
  /** Beat rate at dread 1, in Hz. Higher is more restless. */
  DRONE_BEAT_HZ_MAX: 1.6,
  /** Dread below which the minor-second oscillator is silent. */
  MINOR_SECOND_ONSET_DREAD: 0.25,
  /** Gain of the minor-second oscillator at dread 1 (0 to 1). */
  MINOR_SECOND_GAIN_MAX: 0.6,
  /** Gain of each of the two main oscillators (0 to 1). */
  DRONE_OSC_GAIN: 0.5,
  /** Lowpass over the drone, in Hz. Triangle waves carry harmonics so small speakers hear the beating. */
  DRONE_LOWPASS_HZ: 420,
})

/** Layer (b): whisper bursts. */
const whisper = Object.freeze({
  /** Dread below which there are no whispers. */
  WHISPER_ONSET_DREAD: 0.1,
  /** Mean gap between whispers just above the onset, in ms. Higher is rarer. */
  WHISPER_MEAN_GAP_MS_RARE: 45000,
  /** Mean gap at dread 1, in ms. Lower is busier. */
  WHISPER_MEAN_GAP_MS_FREQUENT: 7000,
  /** Hard minimum between two whispers, in ms. */
  WHISPER_MIN_GAP_MS: 2500,
  WHISPER_DURATION_MS_MIN: 700,
  WHISPER_DURATION_MS_MAX: 1900,
  /** Syllable rate (amplitude modulation), in Hz. */
  WHISPER_SYLLABLE_HZ_MIN: 3,
  WHISPER_SYLLABLE_HZ_MAX: 7,
  /** Sharpness of each formant filter. Higher is more vowel-like and thinner. */
  WHISPER_FORMANT_Q_MIN: 8,
  WHISPER_FORMANT_Q_MAX: 14,
  /** Widest stereo position of a whisper (0 centre, 1 hard side). */
  WHISPER_PAN_MAX: 0.9,
  /** Loudness at dread 0.1 and at dread 1. */
  WHISPER_PEAK_MIN: 0.12,
  WHISPER_PEAK_MAX: 0.3,
  /** Highpass on the noise before the formants, in Hz. */
  WHISPER_HIGHPASS_HZ: 600,
  /** Fraction of the syllable gain that swings (0 steady, 1 fully chopped). */
  WHISPER_AM_DEPTH: 0.5,
  /** Fade-in of a whisper, in ms. */
  WHISPER_ATTACK_MS: 80,
  /** Formant triples in Hz (first, second, third) for the vowels a, e, i, o, u. */
  WHISPER_VOWELS: Object.freeze([
    Object.freeze([730, 1090, 2440]),
    Object.freeze([530, 1840, 2480]),
    Object.freeze([270, 2290, 3010]),
    Object.freeze([570, 840, 2410]),
    Object.freeze([300, 870, 2240]),
  ]),
})

/** Layer (c): the swell while the planchette travels. */
const riser = Object.freeze({
  /** Bandpass centre at the start and at the landing, in Hz. */
  RISER_HZ_START: 180,
  RISER_HZ_END: 2400,
  /** Sharpness of the riser filter. */
  RISER_Q: 1.4,
  /** Loudness at the landing at full dread. */
  RISER_PEAK: 0.35,
  /** Share of the loudness kept at dread 0 (0 to 1). */
  RISER_DREAD_FLOOR: 0.5,
  /** Fade-out when the word lands, in ms. */
  RISER_RELEASE_MS: 80,
  /** Planned length when the board did not report one, in ms. */
  RISER_FALLBACK_MS: 4000,
  /** Shortest and longest planned length accepted, in ms. */
  RISER_MIN_MS: 300,
  RISER_MAX_MS: 12000,
  /** Share of the voice length at which it peaks (the rest is a safety fade-out). */
  RISER_PEAK_AT_FRACTION: 0.75,
})

/** Layer (c), second half: the thump when the word lands. */
const impact = Object.freeze({
  /** Thump pitch glide, in Hz. */
  IMPACT_HZ_START: 70,
  IMPACT_HZ_END: 38,
  /** Loudness at dread 1. */
  IMPACT_PEAK: 0.55,
  /** Share of the loudness kept at dread 0 (0 to 1). */
  IMPACT_DREAD_FLOOR: 0.4,
  /** Lowpass on the noise body of the thump, in Hz. */
  IMPACT_BODY_LOWPASS_HZ: 220,
  /** Weight of the noise body against the sine thump (0 to 1). */
  IMPACT_BODY_WEIGHT: 0.3,
  IMPACT_DECAY_MS: 600,
  IMPACT_ATTACK_MS: 6,
  /** After the impact the ambient layer ducks for this long, in ms. */
  DEAD_AIR_AFTER_IMPACT_MS: 600,
})

/** Layer (d): the groan of old wood. */
const woodCreak = Object.freeze({
  /** Dread below which there are no wood creaks. */
  WOOD_CREAK_ONSET_DREAD: 0.15,
  WOOD_CREAK_MEAN_GAP_MS_RARE: 60000,
  WOOD_CREAK_MEAN_GAP_MS_FREQUENT: 14000,
  /** Hard minimum between two wood creaks, in ms. */
  WOOD_CREAK_MIN_GAP_MS: 6000,
  /** Sawtooth pitch glide, in Hz. */
  WOOD_CREAK_HZ_START: 95,
  WOOD_CREAK_HZ_END: 58,
  /** Resonance of the lowpass (higher is a stronger squeal). */
  WOOD_CREAK_Q: 9,
  /** Lowpass sweep, in Hz. */
  WOOD_CREAK_CUTOFF_START_HZ: 700,
  WOOD_CREAK_CUTOFF_END_HZ: 240,
  WOOD_CREAK_MS_MIN: 600,
  WOOD_CREAK_MS_MAX: 1400,
  WOOD_CREAK_PEAK: 0.3,
  WOOD_CREAK_PAN_MAX: 0.6,
  /** Friction noise mixed in (0 to 1). */
  WOOD_CREAK_NOISE_WEIGHT: 0.15,
  WOOD_CREAK_NOISE_HZ: 900,
  /** Random detune of the sawtooth, in cents (plus or minus). */
  WOOD_CREAK_DETUNE_CENTS: 12,
  WOOD_CREAK_ATTACK_MS: 40,
})

/** Layer (e): the end. */
const goodbye = Object.freeze({
  /** The drone falls and fades over this long, in ms. */
  TAPE_STOP_MS: 2500,
  /** The drone ends at this share of its pitch (0.25 is two octaves down). */
  TAPE_STOP_END_RATIO: 0.25,
  /** The toll: fundamental in Hz, then inharmonic partials as ratios of it. */
  TOLL_HZ: 73.4,
  TOLL_PARTIAL_RATIOS: Object.freeze([2, 2.76, 5.4]),
  /** Weights of the partials (the fundamental has TOLL_FUNDAMENTAL_WEIGHT). All together at most 1. */
  TOLL_PARTIAL_WEIGHTS: Object.freeze([0.25, 0.15, 0.1]),
  TOLL_FUNDAMENTAL_WEIGHT: 0.5,
  TOLL_ATTACK_MS: 8,
  TOLL_DECAY_MS: 3500,
  TOLL_PEAK: 0.55,
})

export const DREAD_TUNING = Object.freeze({
  curve,
  safety,
  drone,
  whisper,
  riser,
  impact,
  woodCreak,
  goodbye,
})
