import {
  BOARD_FADE_MS,
  DWELL_MS,
  GLIDE_MS,
  HESITATION_MAX_MS,
} from "@/lib/board/timing"
import {
  impactPlan,
  initialPlannerState,
  planDreadEvents,
  riserPlan,
  tapeStopPlan,
  tollPlan,
  type DreadPlannerState,
  type WhisperPlan,
  type WoodCreakPlan,
} from "@/lib/sound/dread-schedule"
import { DREAD_TUNING } from "@/lib/sound/dread-tuning"
import {
  FADE_TIME_MS,
  MASTER_GAIN_CAP,
  SCRAPE_CENTRE_HZ_MIN,
  dreadFromVeil,
  droneFrequencies,
  minorSecondGain,
  panForBoardX,
  scrapeSchedule,
  slideSpeed,
  soundMapping,
} from "@/lib/sound/mapping"

/** Event_Sound_Cap: hesitation creaks, slides, chimes and word ticks. */
export const EVENT_SOUND_CAP = 8
/** Voice_Cap: every One_Shot_Voice, Event_Sounds included. */
export const VOICE_CAP = 12
/** Req 14.1 */
export const SKIP_FADE_MS = 150
/** Req 14.4 */
export const CANCEL_RELEASE_MS = 30
/** Req 5.6 */
export const WORD_TICK_MIN_GAP_MS = 80

/** Minimum gap between veil creak start times (Req 6.3). */
export const CREAK_MIN_GAP_MS = 500

/** Where a slide happens on the board. Both fields are optional. */
export interface SlideOptions {
  /** Board x position (0 to BOARD_WIDTH) the planchette moves to. */
  x?: number
  /** Board distance of the move, in board units. */
  distance?: number
}
export interface SoundEngineOptions {
  /** Source of randomness in [0, 1). Tests inject a seeded generator. */
  random?: () => number
}
export interface AmbientSoundHandle {
  /** Ramp Drone_Gain / Wind_Filter_Frequency from the Sound_Mapping. */
  setVeil(veilThickness: number): void
  /** Event_Sounds. Each no-ops past the caps. Lengths follow the arguments. */
  playHesitation(durationMs: number): void
  playSlide(durationMs: number, options?: SlideOptions): void
  playChime(durationMs?: number): void
  playWordTick(): void
  /** Veil creak (not an Event_Sound). */
  playCreak(): void
  /** Starts/stops the heartbeat scheduler; rate is read from last setVeil(). */
  setHeartbeatActive(active: boolean): void
  /**
   * Starts the pre-answer riser: filtered noise that swells over the planned
   * answer length in ms. Replaces a riser still running.
   */
  playRiser(plannedMs: number): void
  /**
   * The word lands: releases the riser, plays a low impact and ducks the
   * ambient layer for DEAD_AIR_AFTER_IMPACT_MS. Not called on skip.
   */
  playImpact(): void
  /**
   * GOODBYE: the drone falls in pitch and fades like a tape stop, then one low
   * toll. Idempotent per session. Starts the closed state.
   */
  playGoodbye(): void
  /** Silent close (a reloaded closed session): fades the ambient layer over BOARD_FADE_MS. */
  closingFade(): void
  /** Req 14. Releases every live Event_Sound. Idempotent. */
  releaseEventSounds(mode: "skip" | "cancel"): void
  /** Req 8: fades Master_Gain to the cap / to 0, optionally suspending after. */
  fadeIn(): void
  fadeOut(options?: { suspend?: boolean }): Promise<void>
  resume(): Promise<void>
  /** Stops everything, disconnects every node, closes the AudioContext. */
  dispose(): Promise<void>
}

// ---- Tuning constants ---------------------------------------------------
// Small speakers (laptops, phones) reproduce almost nothing below 120 Hz, so
// every voice keeps its fundamental energy above SMALL_SPEAKER_MIN_HZ and
// carries upper harmonics, a click or a mid-band layer. The contract between
// voices is the peak order: tick < chime < slide and creak. Within a voice the
// partial weights sum to 1, so a voice never exceeds its own peak gain.
/** Documented floor for audible fundamentals (Req 5.x, 6.x, 7.x). */
export const SMALL_SPEAKER_MIN_HZ = 120
// Peak gains before the 0.3 Master_Gain.
const PEAK_TICK = 0.04
const PEAK_CHIME = 0.35
const PEAK_SLIDE = 0.45
const PEAK_HESITATION = 0.4
const PEAK_CREAK = 0.4
const PEAK_BEAT = 0.5
// Creak (hesitation creak and veil creak share one recipe): two detuned
// sawtooths in 140 to 220 Hz, lowpassed near 1.1 kHz for upper harmonics, plus
// a little bandpassed noise.
const CREAK_FUNDAMENTAL_HZ_START = 210
const CREAK_FUNDAMENTAL_HZ_END = 150
const HESITATION_FUNDAMENTAL_HZ_START = 200
const HESITATION_FUNDAMENTAL_HZ_END = 160
const CREAK_DETUNE_RATIO = 1.012
const CREAK_LOWPASS_HZ = 1100
const CREAK_LOWPASS_Q = 3
const CREAK_NOISE_HZ = 1000
const CREAK_NOISE_Q = 1.5
const CREAK_WEIGHT_FUNDAMENTAL = 0.5
const CREAK_WEIGHT_DETUNED = 0.3
const CREAK_WEIGHT_NOISE = 0.2
// Slide: stick-slip scrape. Segment levels, lengths and the centre-frequency
// range come from lib/sound/mapping.ts (scrapeSchedule, scrapeCentreHz).
const SCRAPE_Q = 2
/** Ramp that turns each stick-slip jump into a fast, click-free step. */
const SCRAPE_JUMP_MS = 4
// Room reverb: a generated impulse response and a wet send from event sounds.
// The dry path is the voice itself at unity, so the wet send level is the
// balance. It stays at or below REVERB_WET_MAX.
const REVERB_SECONDS = 2.5
const REVERB_CHANNELS = 2
/** Amplitude decay over the whole response: 6.9 is -60 dB. */
const REVERB_DECAY_RATE = 6.9
const REVERB_WET_MAX = 0.35
const REVERB_WET = 0.3
// Dead air: drone and wind duck while the planchette hesitates.
const DEAD_AIR_LEVEL = 0.1
const DEAD_AIR_DUCK_MS = 150
const DEAD_AIR_RESTORE_MS = 400
/** Skip and cancel restore at once, with only a click-free ramp. */
const DEAD_AIR_IMMEDIATE_MS = 5
// Chime: two partials with a soft exponential decay.
const CHIME_PARTIAL_HZ_LOW = 880
const CHIME_PARTIAL_HZ_HIGH = 1320
const CHIME_WEIGHT_LOW = 0.65
const CHIME_WEIGHT_HIGH = 0.35
const CHIME_ATTACK_MS = 8
// Heartbeat: low thump plus a short mid-frequency click.
const BEAT_THUMP_HZ_START = 62
const BEAT_THUMP_HZ_END = 40
const BEAT_CLICK_HZ = 900
const BEAT_CLICK_MS = 30
const BEAT_WEIGHT_THUMP = 0.5
const BEAT_WEIGHT_CLICK = 0.5
// Master limiter. Declared peaks that can sound together at veil 0 are
// drone 1.0 (two unit sines at DRONE_LEVEL 0.5) + wind 0.3 + swell 0.5 +
// beat 0.5 + creak 0.4 + slide 0.45 + chime 0.35 = 3.5. Master_Gain 0.3 turns
// that into 1.05 of full scale, above 1.0 before any noise crest factor, so
// the master bus ends in a limiter.
const LIMITER_THRESHOLD_DB = -3
const LIMITER_KNEE_DB = 6
const LIMITER_RATIO = 20
const LIMITER_ATTACK_S = 0.003
const LIMITER_RELEASE_S = 0.25
const DRONE_LEVEL = 0.5
const WIND_LEVEL = 0.3
const AMBIENT_ATTACK_MS = 200
const VEIL_RAMP_MS = 250

const MIN_VOICE_MS = 20
const MIN_RELEASE_MS = DREAD_TUNING.safety.MIN_RELEASE_MS
/** Release used when a voice is evicted to admit another. */
const EVICT_RELEASE_MS = 5
/** Wall-clock slack after a voice's scheduled end before the fallback cleanup. */
const CLEANUP_SLACK_MS = 50
const TICK_MS = 50
const CREAK_MS = 700
const BEAT_MS = 350
const MAX_QUEUED_CREAKS = 4
const NOISE_SECONDS = 2

type VoiceKind =
  | "hesitation"
  | "slide"
  | "chime"
  | "tick"
  | "creak"
  | "beat"
  | "whisper"
  | "woodcreak"
  | "riser"
  | "impact"
  | "toll"
type Shape = "linear" | "exp" | "beat"
type Source = OscillatorNode | AudioBufferSourceNode

const EVENT_KINDS: ReadonlySet<VoiceKind> = new Set([
  "hesitation",
  "slide",
  "chime",
  "tick",
])
const isEvent = (kind: VoiceKind) => EVENT_KINDS.has(kind)
/** Ambient colour: never evicts anything, and is evicted first. */
const COLOUR_KINDS: ReadonlySet<VoiceKind> = new Set(["whisper", "woodcreak"])
/** Admitted even when the pool is full (an event sound is evicted for them). */
const PRIORITY_KINDS: ReadonlySet<VoiceKind> = new Set([
  "riser",
  "impact",
  "toll",
])
interface VoiceOptions {
  /** Start even after the session closed (the toll). */
  allowClosed?: boolean
  /** Send to the reverb, as event sounds do. */
  wet?: boolean
}

interface Voice {
  id: number
  kind: VoiceKind
  env: GainNode
  nodes: AudioNode[]
  sources: Source[]
  timer: ReturnType<typeof setTimeout> | null
  /** Audio-clock end of the current envelope, in seconds. */
  endTime: number
  releasing: boolean
  done: boolean
}

interface VoiceBuilder {
  t0: number
  t1: number
  lengthSec: number
  out: AudioNode
  /** Tracks a node so cleanup disconnects it. */
  track: <T extends AudioNode>(node: T) => T
  /** Tracks a source; it is started at t0 and stopped at t1. */
  oscillator: (type: OscillatorType, frequencyHz: number) => OscillatorNode
  noise: () => AudioBufferSourceNode
  /** Looping white noise, for hiss (whispers, riser). */
  whiteNoise: () => AudioBufferSourceNode
  /** Randomness for this voice; the engine's injected generator. */
  random: () => number
  panner: (pan: number) => StereoPannerNode
  filter: (
    type: BiquadFilterType,
    frequencyHz: number,
    q: number
  ) => BiquadFilterNode
}

function safely(fn: () => void) {
  try {
    fn()
  } catch {
    // Already stopped or disconnected.
  }
}

/**
 * Builds the ambient layer and the voice pool on an existing AudioContext.
 * The engine never creates the context and never touches window, document or
 * React. It fades Master_Gain in on creation. Throws if node creation fails.
 */
export function createSoundEngine(
  context: AudioContext,
  options: SoundEngineOptions = {}
): AmbientSoundHandle {
  const random = options.random ?? Math.random
  const ambientNodes: AudioNode[] = []
  const ambientSources: Source[] = []

  function ambientTrack<T extends AudioNode>(node: T): T {
    ambientNodes.push(node)
    return node
  }

  function ramp(param: AudioParam, target: number, ms: number) {
    const now = context.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(target, now + ms / 1000)
  }

  // ---- Master and ambient ------------------------------------------------
  let master: GainNode
  let limiter: DynamicsCompressorNode
  let noiseBuffer: AudioBuffer
  let whiteNoiseBuffer: AudioBuffer
  let droneGain: GainNode
  let droneLowOsc: OscillatorNode
  let droneHighOsc: OscillatorNode
  let droneMinorOsc: OscillatorNode
  let minorGain: GainNode
  let windGain: GainNode
  let windFilter: BiquadFilterNode
  let duck: GainNode
  let wetSend: GainNode

  function rampMaster(target: number, ms: number) {
    ramp(master.gain, Math.min(Math.max(target, 0), MASTER_GAIN_CAP), ms)
  }

  try {
    master = ambientTrack(context.createGain())
    master.gain.setValueAtTime(0, context.currentTime)
    limiter = ambientTrack(context.createDynamicsCompressor())
    limiter.threshold.value = LIMITER_THRESHOLD_DB
    limiter.knee.value = LIMITER_KNEE_DB
    limiter.ratio.value = LIMITER_RATIO
    limiter.attack.value = LIMITER_ATTACK_S
    limiter.release.value = LIMITER_RELEASE_S
    master.connect(limiter)
    limiter.connect(context.destination)

    const length = Math.max(1, Math.floor(context.sampleRate * NOISE_SECONDS))
    noiseBuffer = context.createBuffer(1, length, context.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.04 * (random() * 2 - 1)) / 1.04
      data[i] = last * 12
    }
    whiteNoiseBuffer = context.createBuffer(1, length, context.sampleRate)
    const white = whiteNoiseBuffer.getChannelData(0)
    for (let i = 0; i < white.length; i++) white[i] = random() * 2 - 1

    const t = context.currentTime
    // Drone: two detuned triangle oscillators around 55 Hz (slow beating) and
    // a minor second above them that fades in with dread. Triangles carry
    // upper harmonics, so small speakers still play the beating.
    const droneHz = droneFrequencies(0)
    const droneLowpass = ambientTrack(context.createBiquadFilter())
    droneLowpass.type = "lowpass"
    droneLowpass.frequency.value = DREAD_TUNING.drone.DRONE_LOWPASS_HZ
    const makeDroneOsc = (hz: number) => {
      const osc = ambientTrack(context.createOscillator())
      osc.type = "triangle"
      osc.frequency.value = hz
      osc.start(t)
      ambientSources.push(osc)
      return osc
    }
    droneLowOsc = makeDroneOsc(droneHz.lowHz)
    droneHighOsc = makeDroneOsc(droneHz.highHz)
    droneMinorOsc = makeDroneOsc(droneHz.minorSecondHz)
    droneGain = ambientTrack(context.createGain())
    droneGain.gain.setValueAtTime(0, t)
    droneLowpass.connect(droneGain)
    windGain = ambientTrack(context.createGain())
    windGain.gain.setValueAtTime(0, t)
    // Per-oscillator gains come after the drone and wind gains on purpose.
    const lowGain = ambientTrack(context.createGain())
    lowGain.gain.value = DREAD_TUNING.drone.DRONE_OSC_GAIN
    droneLowOsc.connect(lowGain)
    lowGain.connect(droneLowpass)
    const highGain = ambientTrack(context.createGain())
    highGain.gain.value = DREAD_TUNING.drone.DRONE_OSC_GAIN
    droneHighOsc.connect(highGain)
    highGain.connect(droneLowpass)
    minorGain = ambientTrack(context.createGain())
    minorGain.gain.setValueAtTime(0, t)
    droneMinorOsc.connect(minorGain)
    minorGain.connect(droneLowpass)
    windFilter = ambientTrack(context.createBiquadFilter())
    windFilter.type = "lowpass"
    windFilter.connect(windGain)
    const wind = ambientTrack(context.createBufferSource())
    wind.buffer = noiseBuffer
    wind.loop = true
    wind.connect(windFilter)
    wind.start(t)
    ambientSources.push(wind)
    // Dead air: one shared gain after the drone and the wind.
    duck = ambientTrack(context.createGain())
    droneGain.connect(duck)
    windGain.connect(duck)
    duck.connect(master)
    // Reverb: generated impulse response, wet send into the master.
    const irLength = Math.max(
      1,
      Math.floor(context.sampleRate * REVERB_SECONDS)
    )
    const impulse = context.createBuffer(
      REVERB_CHANNELS,
      irLength,
      context.sampleRate
    )
    for (let channel = 0; channel < REVERB_CHANNELS; channel++) {
      const ir = impulse.getChannelData(channel)
      for (let i = 0; i < ir.length; i++) {
        ir[i] =
          (random() * 2 - 1) * Math.exp((-REVERB_DECAY_RATE * i) / irLength)
      }
    }
    const convolver = ambientTrack(context.createConvolver())
    convolver.buffer = impulse
    convolver.connect(master)
    wetSend = ambientTrack(context.createGain())
    wetSend.gain.value = Math.min(REVERB_WET, REVERB_WET_MAX)
    wetSend.connect(convolver)
  } catch (error) {
    for (const s of ambientSources) safely(() => s.stop())
    for (const n of ambientNodes) safely(() => n.disconnect())
    throw error
  }

  let lastBpm = 0
  let disposed = false
  /** True from closingFade() until a fresh session (setVeil(100)). */
  let closed = false
  /** True while the context is suspended on purpose. */
  let suspended = false
  /** True after GOODBYE has started, until a fresh session. */
  let goodbyePlayed = false
  /** True while sound is faded out or muted: no dread events start. */
  let silenced = false
  /** The veil the ambient layer was last set to. */
  let currentVeil = 100
  function applyVeil(veil: number, ms: number) {
    const mapped = soundMapping(veil)
    lastBpm = mapped.heartbeatBpm
    currentVeil = veil
    const dread = dreadFromVeil(veil)
    const hz = droneFrequencies(dread)
    ramp(droneGain.gain, mapped.droneGain * DRONE_LEVEL, ms)
    ramp(windFilter.frequency, mapped.windFilterFrequencyHz, ms)
    ramp(droneHighOsc.frequency, hz.highHz, ms)
    ramp(minorGain.gain, minorSecondGain(dread), ms)
  }

  applyVeil(100, AMBIENT_ATTACK_MS)
  ramp(windGain.gain, WIND_LEVEL, AMBIENT_ATTACK_MS)
  rampMaster(MASTER_GAIN_CAP, FADE_TIME_MS)

  // ---- Voices ------------------------------------------------------------
  const voices = new Map<number, Voice>()
  /** Evicted voices finishing their short release; not counted toward caps. */
  const tails = new Set<Voice>()
  let nextVoiceId = 1

  /** True while the drone and wind are ducked for a hesitation. */
  let ducked = false
  /** Ducks while a hesitation voice plays and restores when none is left. */
  function syncDeadAir(restoreMs: number) {
    if (disposed) return
    const active = [...voices.values()].some(
      (v) => v.kind === "hesitation" && !v.releasing && !v.done
    )
    if (active && !ducked) {
      ducked = true
      ramp(duck.gain, DEAD_AIR_LEVEL, DEAD_AIR_DUCK_MS)
    } else if (!active && ducked) {
      ducked = false
      ramp(duck.gain, 1, restoreMs)
    }
  }
  function cleanup(voice: Voice) {
    if (voice.done) return
    voice.done = true
    if (voice.timer !== null) clearTimeout(voice.timer)
    voice.timer = null
    for (const s of voice.sources) {
      s.onended = null
      safely(() => s.stop())
    }
    for (const n of voice.nodes) safely(() => n.disconnect())
    safely(() => voice.env.disconnect())
    voices.delete(voice.id)
    tails.delete(voice)
    if (voice.kind === "hesitation") syncDeadAir(DEAD_AIR_RESTORE_MS)
  }

  function releaseVoice(voice: Voice, ms: number) {
    if (voice.done) return
    const rel = Math.max(ms, MIN_RELEASE_MS)
    const now = context.currentTime
    const end = now + rel / 1000
    if (voice.releasing && voice.endTime <= end) return
    voice.releasing = true
    voice.endTime = end
    safely(() => {
      const g = voice.env.gain
      g.cancelScheduledValues(now)
      g.setValueAtTime(g.value, now)
      g.linearRampToValueAtTime(0, end)
    })
    for (const s of voice.sources) safely(() => s.stop(end))
    if (voice.timer !== null) clearTimeout(voice.timer)
    voice.timer = setTimeout(() => cleanup(voice), rel + CLEANUP_SLACK_MS)
  }

  function evict(voice: Voice) {
    voices.delete(voice.id)
    tails.add(voice)
    releaseVoice(voice, EVICT_RELEASE_MS)
  }

  function mostRecent(pred: (kind: VoiceKind) => boolean): Voice | null {
    let found: Voice | null = null
    for (const v of voices.values()) {
      if (pred(v.kind) && (found === null || v.id > found.id)) found = v
    }
    return found
  }

  function eventCount() {
    let n = 0
    for (const v of voices.values()) if (isEvent(v.kind)) n++
    return n
  }

  /** Req 5.8 and 9.4 to 9.6. Returns false when the new voice is dropped. */
  function admit(kind: VoiceKind): boolean {
    // Colour never evicts anything.
    if (COLOUR_KINDS.has(kind)) return voices.size < VOICE_CAP
    // Everything else may take the place of a colour voice.
    if (voices.size >= VOICE_CAP) {
      const colour = mostRecent((k) => COLOUR_KINDS.has(k))
      if (colour !== null) evict(colour)
    }
    if (isEvent(kind)) {
      return eventCount() < EVENT_SOUND_CAP && voices.size < VOICE_CAP
    }
    if (voices.size < VOICE_CAP) return true
    const victim = PRIORITY_KINDS.has(kind)
      ? (mostRecent(isEvent) ??
        mostRecent((k) => k === "beat") ??
        mostRecent((k) => k === "creak"))
      : kind === "creak"
        ? (mostRecent(isEvent) ?? mostRecent((k) => k === "beat"))
        : mostRecent(isEvent)
    if (victim === null) return false
    evict(victim)
    return true
  }

  function stopAllVoices() {
    for (const v of [...voices.values()]) cleanup(v)
    for (const v of [...tails]) cleanup(v)
  }

  function applyEnvelope(
    param: AudioParam,
    shape: Shape,
    peak: number,
    t0: number,
    t1: number,
    attackSec: number
  ) {
    param.setValueAtTime(0, t0)
    if (shape === "beat") {
      const len = t1 - t0
      param.linearRampToValueAtTime(peak, t0 + len * 0.03)
      param.linearRampToValueAtTime(peak * 0.2, t0 + len * 0.34)
      param.linearRampToValueAtTime(peak * 0.7, t0 + len * 0.54)
      param.linearRampToValueAtTime(0, t1)
      return
    }
    const peakAt = t0 + Math.min(Math.max(attackSec, 0.005), (t1 - t0) * 0.75)
    param.linearRampToValueAtTime(peak, peakAt)
    if (shape === "exp") {
      param.exponentialRampToValueAtTime(peak * 0.001, t1 - 0.005)
    }
    param.linearRampToValueAtTime(0, t1)
  }

  function startVoice(
    kind: VoiceKind,
    lengthMs: number,
    peak: number,
    shape: Shape,
    attackMs: number,
    build: (b: VoiceBuilder) => void,
    options: VoiceOptions = {}
  ): Voice | null {
    if (disposed || (closed && !options.allowClosed)) return null
    if (!admit(kind)) return null
    const lengthSec = Math.max(lengthMs, MIN_VOICE_MS) / 1000
    const t0 = context.currentTime
    const t1 = t0 + lengthSec
    const voice: Voice = {
      id: nextVoiceId++,
      kind,
      env: context.createGain(),
      nodes: [],
      sources: [],
      timer: null,
      endTime: t1,
      releasing: false,
      done: false,
    }
    try {
      const cappedPeak = Math.min(peak, DREAD_TUNING.safety.EVENT_PEAK_CAP)
      applyEnvelope(voice.env.gain, shape, cappedPeak, t0, t1, attackMs / 1000)
      voice.env.connect(master)
      if (isEvent(kind) || options.wet) voice.env.connect(wetSend)
      const track = <T extends AudioNode>(node: T): T => {
        voice.nodes.push(node)
        return node
      }
      build({
        t0,
        t1,
        lengthSec,
        out: voice.env,
        track,
        oscillator(type, frequencyHz) {
          const o = track(context.createOscillator())
          o.type = type
          o.frequency.value = frequencyHz
          voice.sources.push(o)
          return o
        },
        random,
        panner(pan) {
          const p = track(context.createStereoPanner())
          p.pan.value = pan
          return p
        },
        noise() {
          const s = track(context.createBufferSource())
          s.buffer = noiseBuffer
          s.loop = true
          voice.sources.push(s)
          return s
        },
        whiteNoise() {
          const s = track(context.createBufferSource())
          s.buffer = whiteNoiseBuffer
          s.loop = true
          voice.sources.push(s)
          return s
        },
        filter(type, frequencyHz, q) {
          const f = track(context.createBiquadFilter())
          f.type = type
          f.frequency.value = frequencyHz
          f.Q.value = q
          return f
        },
      })
      for (const s of voice.sources) {
        s.start(t0)
        s.stop(t1)
      }
      const lastSource = voice.sources[voice.sources.length - 1]
      if (lastSource) lastSource.onended = () => cleanup(voice)
      voice.timer = setTimeout(
        () => cleanup(voice),
        lengthSec * 1000 + CLEANUP_SLACK_MS
      )
      voices.set(voice.id, voice)
      if (kind === "hesitation") syncDeadAir(DEAD_AIR_RESTORE_MS)
      return voice
    } catch {
      cleanup(voice)
      return null
    }
  }

  /** A tracked gain that scales one partial of a voice. */
  function mix(b: VoiceBuilder, weight: number, target: AudioNode): GainNode {
    const g = b.track(context.createGain())
    g.gain.value = weight
    g.connect(target)
    return g
  }
  function glide(param: AudioParam, from: number, to: number, b: VoiceBuilder) {
    param.setValueAtTime(from, b.t0)
    param.linearRampToValueAtTime(to, b.t1)
  }
  /** Groan with its fundamental above 120 Hz and harmonics up to ~1.1 kHz. */
  function buildCreak(b: VoiceBuilder, startHz: number, endHz: number) {
    const lp = b.filter("lowpass", CREAK_LOWPASS_HZ, CREAK_LOWPASS_Q)
    lp.connect(b.out)
    const fundamental = b.oscillator("sawtooth", startHz)
    glide(fundamental.frequency, startHz, endHz, b)
    fundamental.connect(mix(b, CREAK_WEIGHT_FUNDAMENTAL, lp))
    const detuned = b.oscillator("sawtooth", startHz * CREAK_DETUNE_RATIO)
    glide(
      detuned.frequency,
      startHz * CREAK_DETUNE_RATIO,
      endHz * CREAK_DETUNE_RATIO,
      b
    )
    detuned.connect(mix(b, CREAK_WEIGHT_DETUNED, lp))
    const bp = b.filter("bandpass", CREAK_NOISE_HZ, CREAK_NOISE_Q)
    bp.connect(mix(b, CREAK_WEIGHT_NOISE, lp))
    b.noise().connect(bp)
  }
  // ---- Event_Sounds -------------------------------------------------------
  function clampedLength(durationMs: number, maxMs: number): number | null {
    if (Number.isNaN(durationMs) || durationMs <= 0) return null
    return Math.min(durationMs, maxMs)
  }

  function playHesitation(durationMs: number) {
    const len = clampedLength(durationMs, HESITATION_MAX_MS)
    if (len === null) return
    startVoice("hesitation", len, PEAK_HESITATION, "linear", len * 0.3, (b) =>
      buildCreak(
        b,
        HESITATION_FUNDAMENTAL_HZ_START,
        HESITATION_FUNDAMENTAL_HZ_END
      )
    )
  }
  function playSlide(durationMs: number, slide: SlideOptions = {}) {
    const len = clampedLength(durationMs, GLIDE_MS)
    if (len === null) return
    const pan = slide.x === undefined ? 0 : panForBoardX(slide.x)
    const speed = slideSpeed(slide.distance, len)
    startVoice("slide", len, PEAK_SLIDE, "linear", len * 0.35, (b) => {
      const panner = b.panner(pan)
      panner.connect(b.out)
      // Stick-slip: irregular level jumps on a gain after the band-pass.
      const friction = b.track(context.createGain())
      friction.connect(panner)
      const bp = b.filter("bandpass", SCRAPE_CENTRE_HZ_MIN, SCRAPE_Q)
      bp.connect(friction)
      b.noise().connect(bp)
      let previous: number | null = null
      for (const step of scrapeSchedule(len, speed, b.random)) {
        const at = b.t0 + step.atMs / 1000
        if (previous === null) {
          friction.gain.setValueAtTime(step.level, at)
          bp.frequency.setValueAtTime(step.centreHz, at)
        } else {
          friction.gain.setValueAtTime(previous, at)
          friction.gain.linearRampToValueAtTime(
            step.level,
            at + SCRAPE_JUMP_MS / 1000
          )
          bp.frequency.linearRampToValueAtTime(step.centreHz, at)
        }
        previous = step.level
      }
    })
  }
  function playChime(durationMs: number = DWELL_MS) {
    if (Number.isNaN(durationMs)) return
    const len = Math.min(Math.max(durationMs, MIN_VOICE_MS), DWELL_MS)
    startVoice("chime", len, PEAK_CHIME, "exp", CHIME_ATTACK_MS, (b) => {
      b.oscillator("sine", CHIME_PARTIAL_HZ_LOW).connect(
        mix(b, CHIME_WEIGHT_LOW, b.out)
      )
      b.oscillator("sine", CHIME_PARTIAL_HZ_HIGH).connect(
        mix(b, CHIME_WEIGHT_HIGH, b.out)
      )
    })
  }
  let lastTickAt = -Infinity
  function playWordTick() {
    const now = context.currentTime
    if ((now - lastTickAt) * 1000 < WORD_TICK_MIN_GAP_MS) return
    const voice = startVoice("tick", TICK_MS, PEAK_TICK, "linear", 5, (b) => {
      const bp = b.filter("bandpass", 3000, 4)
      bp.connect(b.out)
      b.noise().connect(bp)
    })
    if (voice) lastTickAt = now
  }

  // ---- Veil creaks, heartbeat, swell --------------------------------------
  function startCreak() {
    startVoice("creak", CREAK_MS, PEAK_CREAK, "linear", 120, (b) =>
      buildCreak(b, CREAK_FUNDAMENTAL_HZ_START, CREAK_FUNDAMENTAL_HZ_END)
    )
  }
  let creakReservedAt = -Infinity
  const creakTimers = new Set<ReturnType<typeof setTimeout>>()

  function clearCreakQueue() {
    for (const t of creakTimers) clearTimeout(t)
    creakTimers.clear()
    creakReservedAt = -Infinity
  }

  function playCreak() {
    if (disposed || closed) return
    const now = context.currentTime
    const slot = Math.max(now, creakReservedAt + CREAK_MIN_GAP_MS / 1000)
    if (slot <= now) {
      creakReservedAt = now
      startCreak()
      return
    }
    if (creakTimers.size >= MAX_QUEUED_CREAKS) return
    creakReservedAt = slot
    const timer = setTimeout(
      () => {
        creakTimers.delete(timer)
        startCreak()
      },
      (slot - now) * 1000 + 10
    )
    creakTimers.add(timer)
  }

  function playBeat() {
    startVoice("beat", BEAT_MS, PEAK_BEAT, "beat", 10, (b) => {
      const thump = b.oscillator("sine", BEAT_THUMP_HZ_START)
      glide(thump.frequency, BEAT_THUMP_HZ_START, BEAT_THUMP_HZ_END, b)
      thump.connect(mix(b, BEAT_WEIGHT_THUMP, b.out))
      // Short click so the beat carries on small speakers.
      const click = b.oscillator("triangle", BEAT_CLICK_HZ)
      const clickGain = mix(b, BEAT_WEIGHT_CLICK, b.out)
      clickGain.gain.setValueAtTime(BEAT_WEIGHT_CLICK, b.t0)
      clickGain.gain.linearRampToValueAtTime(0, b.t0 + BEAT_CLICK_MS / 1000)
      click.connect(clickGain)
    })
  }
  let heartbeatActive = false
  let heartbeatTimer: ReturnType<typeof setTimeout> | null = null

  function stopHeartbeatTimer() {
    if (heartbeatTimer !== null) clearTimeout(heartbeatTimer)
    heartbeatTimer = null
  }

  function pumpHeartbeat() {
    stopHeartbeatTimer()
    if (!heartbeatActive || closed || disposed || suspended) return
    if (lastBpm <= 0) return
    playBeat()
    heartbeatTimer = setTimeout(pumpHeartbeat, 60000 / lastBpm)
  }

  // ---- Dread layers --------------------------------------------------------
  const { whisper, woodCreak, riser, impact } = DREAD_TUNING

  function currentDread() {
    return dreadFromVeil(currentVeil)
  }

  /** Whisper: white noise through 2 or 3 formants, chopped at a syllable rate. */
  function playWhisper(plan: WhisperPlan) {
    startVoice(
      "whisper",
      plan.durationMs,
      plan.peak,
      "linear",
      whisper.WHISPER_ATTACK_MS,
      (b) => {
        const panner = b.panner(plan.pan)
        panner.connect(b.out)
        // Syllables: a gain that an oscillator swings between 1 - depth and 1.
        const syllables = b.track(context.createGain())
        syllables.gain.value = 1 - whisper.WHISPER_AM_DEPTH
        syllables.connect(panner)
        const lfo = b.oscillator("sine", plan.syllableHz)
        const lfoDepth = b.track(context.createGain())
        lfoDepth.gain.value = whisper.WHISPER_AM_DEPTH
        lfo.connect(lfoDepth)
        lfoDepth.connect(syllables.gain)
        const sum = b.track(context.createGain())
        sum.gain.value = 1
        sum.connect(syllables)
        const hp = b.filter("highpass", whisper.WHISPER_HIGHPASS_HZ, 0.7)
        for (const formant of plan.formants) {
          const bp = b.filter("bandpass", formant.hz, formant.q)
          hp.connect(bp)
          bp.connect(mix(b, 1 / plan.formants.length, sum))
        }
        b.whiteNoise().connect(hp)
      },
      { wet: true }
    )
  }

  /** Wood creak: a low sawtooth glide through a resonant, sweeping lowpass. */
  function playWoodCreak(plan: WoodCreakPlan) {
    startVoice(
      "woodcreak",
      plan.durationMs,
      plan.peak,
      "linear",
      woodCreak.WOOD_CREAK_ATTACK_MS,
      (b) => {
        const panner = b.panner(plan.pan)
        panner.connect(b.out)
        const lp = b.filter(
          "lowpass",
          woodCreak.WOOD_CREAK_CUTOFF_START_HZ,
          woodCreak.WOOD_CREAK_Q
        )
        lp.frequency.setValueAtTime(woodCreak.WOOD_CREAK_CUTOFF_START_HZ, b.t0)
        lp.frequency.linearRampToValueAtTime(
          woodCreak.WOOD_CREAK_CUTOFF_END_HZ,
          b.t1
        )
        lp.connect(panner)
        const saw = b.oscillator("sawtooth", woodCreak.WOOD_CREAK_HZ_START)
        saw.detune.value = plan.detuneCents
        glide(
          saw.frequency,
          woodCreak.WOOD_CREAK_HZ_START,
          woodCreak.WOOD_CREAK_HZ_END,
          b
        )
        saw.connect(mix(b, 1 - woodCreak.WOOD_CREAK_NOISE_WEIGHT, lp))
        const bp = b.filter("bandpass", woodCreak.WOOD_CREAK_NOISE_HZ, 1.5)
        bp.connect(mix(b, woodCreak.WOOD_CREAK_NOISE_WEIGHT, lp))
        b.noise().connect(bp)
      },
      { wet: true }
    )
  }

  // Random dread events: one timer chain asks a pure planner what to play.
  let plannerState: DreadPlannerState = initialPlannerState()
  let dreadTimer: ReturnType<typeof setTimeout> | null = null
  function stopDreadLoop() {
    if (dreadTimer !== null) clearTimeout(dreadTimer)
    dreadTimer = null
  }
  function startDreadLoop() {
    if (dreadTimer !== null) return
    if (disposed || closed || suspended || silenced) return
    dreadTimer = setTimeout(dreadTick, DREAD_TUNING.curve.DREAD_TICK_MS)
  }
  function dreadTick() {
    dreadTimer = null
    if (disposed || closed || suspended || silenced) return
    const planned = planDreadEvents(
      plannerState,
      {
        dread: currentDread(),
        nowMs: context.currentTime * 1000,
        tickMs: DREAD_TUNING.curve.DREAD_TICK_MS,
      },
      random
    )
    plannerState = planned.state
    for (const event of planned.events) {
      if (event.kind === "whisper") playWhisper(event.plan)
      else playWoodCreak(event.plan)
    }
    startDreadLoop()
  }
  /** Releases whispers and wood creaks (they are ambient colour). */
  function releaseColour(ms: number) {
    for (const v of [...voices.values()]) {
      if (COLOUR_KINDS.has(v.kind)) releaseVoice(v, ms)
    }
  }

  // Riser and impact.
  let riserVoice: Voice | null = null
  function releaseRiser(ms: number) {
    if (riserVoice && !riserVoice.done) releaseVoice(riserVoice, ms)
    riserVoice = null
  }
  function playRiser(plannedMs: number) {
    if (disposed || closed || silenced) return
    releaseRiser(riser.RISER_RELEASE_MS)
    const plan = riserPlan(plannedMs, currentDread())
    riserVoice = startVoice(
      "riser",
      plan.voiceMs,
      plan.peak,
      "linear",
      plan.riseMs,
      (b) => {
        const bp = b.filter("bandpass", plan.startHz, riser.RISER_Q)
        bp.frequency.setValueAtTime(plan.startHz, b.t0)
        bp.frequency.exponentialRampToValueAtTime(
          plan.endHz,
          b.t0 + plan.riseMs / 1000
        )
        bp.connect(b.out)
        b.whiteNoise().connect(bp)
      },
      { wet: true }
    )
  }
  let impactDuckTimer: ReturnType<typeof setTimeout> | null = null
  function endImpactDuck(restoreMs: number) {
    if (impactDuckTimer !== null) clearTimeout(impactDuckTimer)
    impactDuckTimer = null
    ducked = false
    // A hesitation that is still playing keeps the duck.
    syncDeadAir(restoreMs)
    if (!ducked) ramp(duck.gain, 1, restoreMs)
  }
  function playImpact() {
    if (disposed || closed || silenced) return
    releaseRiser(riser.RISER_RELEASE_MS)
    const plan = impactPlan(currentDread())
    startVoice(
      "impact",
      plan.decayMs,
      plan.peak,
      "exp",
      plan.attackMs,
      (b) => {
        const thump = b.oscillator("sine", plan.startHz)
        glide(thump.frequency, plan.startHz, plan.endHz, b)
        thump.connect(mix(b, 1 - plan.bodyWeight, b.out))
        const lp = b.filter("lowpass", plan.bodyLowpassHz, 1)
        lp.connect(mix(b, plan.bodyWeight, b.out))
        b.noise().connect(lp)
      },
      { wet: true }
    )
    // Dead air after the landing: the ambient layer ducks, then comes back.
    if (impactDuckTimer !== null) clearTimeout(impactDuckTimer)
    ducked = true
    ramp(duck.gain, DEAD_AIR_LEVEL, DEAD_AIR_DUCK_MS)
    impactDuckTimer = setTimeout(
      () => endImpactDuck(DEAD_AIR_RESTORE_MS),
      impact.DEAD_AIR_AFTER_IMPACT_MS
    )
  }

  // GOODBYE: tape stop on the drone, then one toll.
  let tollTimer: ReturnType<typeof setTimeout> | null = null
  function rampExponential(param: AudioParam, target: number, ms: number) {
    const now = context.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.exponentialRampToValueAtTime(Math.max(target, 0.001), now + ms / 1000)
  }
  function playToll() {
    tollTimer = null
    if (disposed) return
    const plan = tollPlan()
    startVoice(
      "toll",
      plan.decayMs,
      plan.peak,
      "exp",
      plan.attackMs,
      (b) => {
        b.oscillator("sine", plan.fundamentalHz).connect(
          mix(b, plan.fundamentalWeight, b.out)
        )
        for (const partial of plan.partials) {
          b.oscillator("sine", partial.hz).connect(
            mix(b, partial.weight, b.out)
          )
        }
      },
      { allowClosed: true, wet: true }
    )
  }
  function playGoodbye() {
    if (disposed || goodbyePlayed || closed) return
    goodbyePlayed = true
    closed = true
    stopHeartbeatTimer()
    clearCreakQueue()
    stopDreadLoop()
    releaseRiser(MIN_RELEASE_MS)
    const tape = tapeStopPlan()
    for (const osc of [droneLowOsc, droneHighOsc, droneMinorOsc]) {
      rampExponential(
        osc.frequency,
        osc.frequency.value * tape.endRatio,
        tape.durationMs
      )
    }
    ramp(droneGain.gain, 0, tape.durationMs)
    ramp(windGain.gain, 0, tape.durationMs)
    for (const v of voices.values()) {
      if (v.kind === "beat" || COLOUR_KINDS.has(v.kind)) {
        releaseVoice(v, tape.durationMs)
      }
    }
    tollTimer = setTimeout(playToll, tape.durationMs)
    closeTimer = setTimeout(
      () => {
        closeTimer = null
        stopAllVoices()
      },
      tape.durationMs + tollPlan().decayMs + 2 * CLEANUP_SLACK_MS
    )
  }
  // ---- Fades and lifecycle --------------------------------------------------
  let fadeTimer: ReturnType<typeof setTimeout> | null = null
  let fadeResolve: (() => void) | null = null
  let closeTimer: ReturnType<typeof setTimeout> | null = null
  function cancelPendingFade() {
    if (fadeTimer !== null) clearTimeout(fadeTimer)
    fadeTimer = null
    const resolve = fadeResolve
    fadeResolve = null
    resolve?.()
  }
  function closingFade() {
    if (disposed || closed) return
    closed = true
    stopHeartbeatTimer()
    clearCreakQueue()
    stopDreadLoop()
    releaseRiser(MIN_RELEASE_MS)
    ramp(droneGain.gain, 0, BOARD_FADE_MS)
    ramp(windGain.gain, 0, BOARD_FADE_MS)
    for (const v of voices.values()) {
      if (v.kind === "beat" || COLOUR_KINDS.has(v.kind)) {
        releaseVoice(v, BOARD_FADE_MS)
      }
    }
    closeTimer = setTimeout(() => {
      closeTimer = null
      stopAllVoices()
    }, BOARD_FADE_MS + CLEANUP_SLACK_MS)
  }
  function restoreAmbient() {
    closed = false
    goodbyePlayed = false
    if (closeTimer !== null) clearTimeout(closeTimer)
    closeTimer = null
    if (tollTimer !== null) clearTimeout(tollTimer)
    tollTimer = null
    stopAllVoices()
    riserVoice = null
    endImpactDuck(DEAD_AIR_IMMEDIATE_MS)
    // The drone is silent here, so its pitch can return at once.
    const now = context.currentTime
    const base = droneFrequencies(0)
    for (const [osc, hz] of [
      [droneLowOsc, base.lowHz],
      [droneHighOsc, base.highHz],
      [droneMinorOsc, base.minorSecondHz],
    ] as const) {
      osc.frequency.cancelScheduledValues(now)
      osc.frequency.setValueAtTime(hz, now)
    }
    plannerState = initialPlannerState()
    ducked = false
    ramp(duck.gain, 1, FADE_TIME_MS)
    ramp(windGain.gain, WIND_LEVEL, FADE_TIME_MS)
    startDreadLoop()
  }
  let disposePromise: Promise<void> | null = null
  startDreadLoop()
  return {
    setVeil(veilThickness) {
      if (disposed) return
      const fresh = veilThickness === 100
      if (closed) {
        // A full veil means a new session. Anything else is the closed
        // session's own state and must not un-silence the ambient layer.
        if (!fresh) return
        restoreAmbient()
      }
      applyVeil(veilThickness, VEIL_RAMP_MS)
      if (heartbeatActive && lastBpm <= 0) stopHeartbeatTimer()
      else if (heartbeatActive && heartbeatTimer === null) pumpHeartbeat()
    },
    playHesitation,
    playSlide,
    playChime,
    playWordTick,
    playCreak,
    setHeartbeatActive(active) {
      heartbeatActive = active
      if (!active) {
        stopHeartbeatTimer()
        return
      }
      if (heartbeatTimer === null) pumpHeartbeat()
    },
    playRiser,
    playImpact,
    playGoodbye,
    closingFade,
    releaseEventSounds(mode) {
      const ms = mode === "skip" ? SKIP_FADE_MS : CANCEL_RELEASE_MS
      for (const v of [...voices.values()]) {
        if (isEvent(v.kind) || v.kind === "riser") releaseVoice(v, ms)
      }
      riserVoice = null
      // Skip and cancel end the dead air at once, and play no impact.
      endImpactDuck(DEAD_AIR_IMMEDIATE_MS)
      syncDeadAir(DEAD_AIR_IMMEDIATE_MS)
    },
    fadeIn() {
      if (disposed) return
      cancelPendingFade()
      silenced = false
      rampMaster(MASTER_GAIN_CAP, FADE_TIME_MS)
      startDreadLoop()
    },
    fadeOut(options) {
      if (disposed) return Promise.resolve()
      cancelPendingFade()
      silenced = true
      stopDreadLoop()
      releaseRiser(MIN_RELEASE_MS)
      releaseColour(FADE_TIME_MS)
      rampMaster(0, FADE_TIME_MS)
      return new Promise<void>((resolve) => {
        fadeResolve = resolve
        fadeTimer = setTimeout(async () => {
          fadeTimer = null
          fadeResolve = null
          if (options?.suspend && !disposed) {
            suspended = true
            stopHeartbeatTimer()
            clearCreakQueue()
            stopDreadLoop()
            stopAllVoices()
            try {
              await context.suspend()
            } catch {
              // Suspend is best effort.
            }
          }
          resolve()
        }, FADE_TIME_MS)
      })
    },
    async resume() {
      if (disposed) return
      await context.resume()
      suspended = false
      pumpHeartbeat()
      startDreadLoop()
    },
    dispose() {
      if (disposePromise) return disposePromise
      disposed = true
      cancelPendingFade()
      stopHeartbeatTimer()
      clearCreakQueue()
      stopDreadLoop()
      if (tollTimer !== null) clearTimeout(tollTimer)
      tollTimer = null
      if (impactDuckTimer !== null) clearTimeout(impactDuckTimer)
      impactDuckTimer = null
      rampMaster(0, FADE_TIME_MS)
      disposePromise = new Promise<void>((resolve) => {
        setTimeout(async () => {
          if (closeTimer !== null) clearTimeout(closeTimer)
          closeTimer = null
          stopAllVoices()
          for (const s of ambientSources) safely(() => s.stop())
          for (const n of ambientNodes) safely(() => n.disconnect())
          try {
            await context.close()
          } catch {
            // Already closed.
          }
          resolve()
        }, FADE_TIME_MS)
      })
      return disposePromise
    },
  }
}
