import {
  BOARD_FADE_MS,
  DWELL_MS,
  GLIDE_MS,
  HESITATION_MAX_MS,
} from "@/lib/board/timing"
import {
  FADE_TIME_MS,
  MASTER_GAIN_CAP,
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

export interface AmbientSoundHandle {
  /** Ramp Drone_Gain / Wind_Filter_Frequency from the Sound_Mapping. */
  setVeil(veilThickness: number): void
  /** Event_Sounds. Each no-ops past the caps. Lengths follow the arguments. */
  playHesitation(durationMs: number): void
  playSlide(durationMs: number): void
  playChime(durationMs?: number): void
  playWordTick(): void
  /** Veil creak (not an Event_Sound). */
  playCreak(): void
  /** Starts/stops the heartbeat scheduler; rate is read from last setVeil(). */
  setHeartbeatActive(active: boolean): void
  /** Starts the closing swell (Req 7.1). Idempotent per session. */
  playSwell(): void
  /** Req 7.2: fades swell, heartbeat and ambient to silence over BOARD_FADE_MS. */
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

// ---- Tuning constants (peak gains are starting values; the contract is
// their order: tick < chime < slide = hesitation < creak, beat, swell) ----
const PEAK_TICK = 0.04
const PEAK_CHIME = 0.1
const PEAK_SLIDE = 0.16
const PEAK_HESITATION = 0.16
const PEAK_CREAK = 0.45
const PEAK_BEAT = 0.4
const PEAK_SWELL = 0.5

const DRONE_LEVEL = 0.5
const WIND_LEVEL = 0.3
const AMBIENT_ATTACK_MS = 200
const VEIL_RAMP_MS = 250

const MIN_VOICE_MS = 20
const MIN_RELEASE_MS = 5
/** Release used when a voice is evicted to admit another. */
const EVICT_RELEASE_MS = 5
/** Wall-clock slack after a voice's scheduled end before the fallback cleanup. */
const CLEANUP_SLACK_MS = 50
const TICK_MS = 50
const CREAK_MS = 700
const BEAT_MS = 350
const SWELL_RISE_MS = 3000
const SWELL_FALL_MS = 1000
const MAX_QUEUED_CREAKS = 4
const NOISE_SECONDS = 2

type VoiceKind =
  "hesitation" | "slide" | "chime" | "tick" | "creak" | "beat" | "swell"
type Shape = "linear" | "exp" | "beat"
type Source = OscillatorNode | AudioBufferSourceNode

const EVENT_KINDS: ReadonlySet<VoiceKind> = new Set([
  "hesitation",
  "slide",
  "chime",
  "tick",
])
const isEvent = (kind: VoiceKind) => EVENT_KINDS.has(kind)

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
export function createSoundEngine(context: AudioContext): AmbientSoundHandle {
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
  let noiseBuffer: AudioBuffer
  let droneGain: GainNode
  let windGain: GainNode
  let windFilter: BiquadFilterNode

  function rampMaster(target: number, ms: number) {
    ramp(master.gain, Math.min(Math.max(target, 0), MASTER_GAIN_CAP), ms)
  }

  try {
    master = ambientTrack(context.createGain())
    master.gain.setValueAtTime(0, context.currentTime)
    master.connect(context.destination)

    const length = Math.max(1, Math.floor(context.sampleRate * NOISE_SECONDS))
    noiseBuffer = context.createBuffer(1, length, context.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04
      data[i] = last * 12
    }

    const t = context.currentTime
    droneGain = ambientTrack(context.createGain())
    droneGain.gain.setValueAtTime(0, t)
    droneGain.connect(master)
    for (const hz of [55, 55.7]) {
      const osc = ambientTrack(context.createOscillator())
      osc.type = "sine"
      osc.frequency.value = hz
      osc.connect(droneGain)
      osc.start(t)
      ambientSources.push(osc)
    }

    windGain = ambientTrack(context.createGain())
    windGain.gain.setValueAtTime(0, t)
    windGain.connect(master)
    windFilter = ambientTrack(context.createBiquadFilter())
    windFilter.type = "lowpass"
    windFilter.connect(windGain)
    const wind = ambientTrack(context.createBufferSource())
    wind.buffer = noiseBuffer
    wind.loop = true
    wind.connect(windFilter)
    wind.start(t)
    ambientSources.push(wind)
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
  let swellPlayed = false

  function applyVeil(veil: number, ms: number) {
    const mapped = soundMapping(veil)
    lastBpm = mapped.heartbeatBpm
    ramp(droneGain.gain, mapped.droneGain * DRONE_LEVEL, ms)
    ramp(windFilter.frequency, mapped.windFilterFrequencyHz, ms)
  }

  applyVeil(100, AMBIENT_ATTACK_MS)
  ramp(windGain.gain, WIND_LEVEL, AMBIENT_ATTACK_MS)
  rampMaster(MASTER_GAIN_CAP, FADE_TIME_MS)

  // ---- Voices ------------------------------------------------------------
  const voices = new Map<number, Voice>()
  /** Evicted voices finishing their short release; not counted toward caps. */
  const tails = new Set<Voice>()
  let nextVoiceId = 1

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
    if (isEvent(kind)) {
      return eventCount() < EVENT_SOUND_CAP && voices.size < VOICE_CAP
    }
    if (voices.size < VOICE_CAP) return true
    const victim =
      kind === "swell"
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
    build: (b: VoiceBuilder) => void
  ): Voice | null {
    if (disposed || closed) return null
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
      applyEnvelope(voice.env.gain, shape, peak, t0, t1, attackMs / 1000)
      voice.env.connect(master)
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
        noise() {
          const s = track(context.createBufferSource())
          s.buffer = noiseBuffer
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
      return voice
    } catch {
      cleanup(voice)
      return null
    }
  }

  // ---- Event_Sounds -------------------------------------------------------
  function clampedLength(durationMs: number, maxMs: number): number | null {
    if (Number.isNaN(durationMs) || durationMs <= 0) return null
    return Math.min(durationMs, maxMs)
  }

  function playHesitation(durationMs: number) {
    const len = clampedLength(durationMs, HESITATION_MAX_MS)
    if (len === null) return
    startVoice("hesitation", len, PEAK_HESITATION, "linear", len * 0.3, (b) => {
      const lp = b.filter("lowpass", 240, 1)
      lp.connect(b.out)
      for (const [hz, detune] of [
        [58, 0],
        [58, 2.5],
      ]) {
        const o = b.oscillator("sawtooth", hz + detune)
        o.frequency.setValueAtTime(hz + detune, b.t0)
        o.frequency.linearRampToValueAtTime(
          (hz + detune) * 0.9,
          b.t0 + b.lengthSec / 2
        )
        o.frequency.linearRampToValueAtTime((hz + detune) * 0.96, b.t1)
        o.connect(lp)
      }
    })
  }

  function playSlide(durationMs: number) {
    const len = clampedLength(durationMs, GLIDE_MS)
    if (len === null) return
    startVoice("slide", len, PEAK_SLIDE, "linear", len * 0.35, (b) => {
      const bp = b.filter("bandpass", 300, 2)
      bp.frequency.setValueAtTime(300, b.t0)
      bp.frequency.linearRampToValueAtTime(1800, b.t1)
      bp.connect(b.out)
      b.noise().connect(bp)
    })
  }

  function playChime(durationMs: number = DWELL_MS) {
    if (Number.isNaN(durationMs)) return
    const len = Math.min(Math.max(durationMs, MIN_VOICE_MS), DWELL_MS)
    startVoice("chime", len, PEAK_CHIME, "exp", 8, (b) => {
      const partial = b.track(context.createGain())
      partial.gain.value = 0.35
      partial.connect(b.out)
      b.oscillator("sine", 880).connect(b.out)
      b.oscillator("sine", 1320).connect(partial)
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
    startVoice("creak", CREAK_MS, PEAK_CREAK, "linear", 120, (b) => {
      const lp = b.filter("lowpass", 420, 6)
      lp.connect(b.out)
      const saw = b.oscillator("sawtooth", 90)
      saw.frequency.setValueAtTime(90, b.t0)
      saw.frequency.linearRampToValueAtTime(48, b.t1)
      saw.connect(lp)
      const bp = b.filter("bandpass", 220, 3)
      bp.connect(lp)
      b.noise().connect(bp)
    })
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
      const o = b.oscillator("sine", 62)
      o.frequency.setValueAtTime(62, b.t0)
      o.frequency.linearRampToValueAtTime(40, b.t1)
      o.connect(b.out)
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

  let swell: Voice | null = null
  function playSwell() {
    if (swellPlayed || disposed || closed) return
    swellPlayed = true
    swell = startVoice(
      "swell",
      SWELL_RISE_MS + SWELL_FALL_MS,
      PEAK_SWELL,
      "linear",
      SWELL_RISE_MS,
      (b) => {
        const lp = b.filter("lowpass", 500, 1)
        lp.connect(b.out)
        for (const hz of [73.4, 110, 146.8])
          b.oscillator("sine", hz).connect(lp)
      }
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
    ramp(droneGain.gain, 0, BOARD_FADE_MS)
    ramp(windGain.gain, 0, BOARD_FADE_MS)
    if (swell && !swell.done) releaseVoice(swell, BOARD_FADE_MS)
    for (const v of voices.values()) {
      if (v.kind === "beat") releaseVoice(v, BOARD_FADE_MS)
    }
    closeTimer = setTimeout(() => {
      closeTimer = null
      stopAllVoices()
    }, BOARD_FADE_MS + CLEANUP_SLACK_MS)
  }

  function restoreAmbient() {
    closed = false
    swellPlayed = false
    swell = null
    if (closeTimer !== null) clearTimeout(closeTimer)
    closeTimer = null
    stopAllVoices()
    ramp(windGain.gain, WIND_LEVEL, FADE_TIME_MS)
  }

  let disposePromise: Promise<void> | null = null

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
    playSwell,
    closingFade,
    releaseEventSounds(mode) {
      const ms = mode === "skip" ? SKIP_FADE_MS : CANCEL_RELEASE_MS
      for (const v of [...voices.values()]) {
        if (isEvent(v.kind)) releaseVoice(v, ms)
      }
    },
    fadeIn() {
      if (disposed) return
      cancelPendingFade()
      rampMaster(MASTER_GAIN_CAP, FADE_TIME_MS)
    },
    fadeOut(options) {
      if (disposed) return Promise.resolve()
      cancelPendingFade()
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
    },
    dispose() {
      if (disposePromise) return disposePromise
      disposed = true
      cancelPendingFade()
      stopHeartbeatTimer()
      clearCreakQueue()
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
