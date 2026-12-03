/**
 * Minimal fake Web Audio for engine tests. Records connections, automation and
 * start/stop calls. Time is virtual: `advance(ms)` steps the audio clock and
 * the injected timer function together in 10 ms steps and fires `onended` for
 * sources whose stop time has passed.
 */

interface ParamEvent {
  type: "set" | "linear" | "exp"
  value: number
  time: number
}

export class FakeParam {
  value: number
  events: ParamEvent[] = []
  constructor(initial = 0) {
    this.value = initial
  }
  setValueAtTime(value: number, time: number) {
    this.value = value
    this.events.push({ type: "set", value, time })
    return this
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.value = value
    this.events.push({ type: "linear", value, time })
    return this
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.value = value
    this.events.push({ type: "exp", value, time })
    return this
  }
  cancelScheduledValues(time: number) {
    this.events = this.events.filter((e) => e.time < time)
    return this
  }
  /** Highest value this param is ever scheduled to reach. */
  peak(): number {
    return this.events.reduce((m, e) => Math.max(m, e.value), 0)
  }
  /** Time of the last scheduled event, or -Infinity when none. */
  lastEventTime(): number {
    return this.events.reduce((m, e) => Math.max(m, e.time), -Infinity)
  }
  /** The last scheduled ramp or set that targets `value`, if any. */
  lastEvent(): ParamEvent | undefined {
    return this.events[this.events.length - 1]
  }
}

export class FakeNode {
  outputs = new Set<FakeNode>()
  disconnected = false
  readonly createdAt: number
  constructor(protected readonly ctx: FakeAudioContext) {
    this.createdAt = ctx.currentTime
  }
  connect<T>(target: T): T {
    this.outputs.add(target as unknown as FakeNode)
    return target
  }
  disconnect() {
    this.outputs.clear()
    this.disconnected = true
  }
}

export class FakeGain extends FakeNode {
  gain = new FakeParam(1)
}

export class FakeBiquad extends FakeNode {
  type = "lowpass"
  frequency = new FakeParam(350)
  Q = new FakeParam(1)
  gain = new FakeParam(0)
}

export class FakePanner extends FakeNode {
  pan = new FakeParam(0)
}
export class FakeConvolver extends FakeNode {
  buffer: FakeBuffer | null = null
  normalize = true
}
export class FakeCompressor extends FakeNode {
  threshold = new FakeParam(-24)
  knee = new FakeParam(30)
  ratio = new FakeParam(12)
  attack = new FakeParam(0.003)
  release = new FakeParam(0.25)
}
abstract class FakeSource extends FakeNode {
  onended: (() => void) | null = null
  startedAt: number | null = null
  stopAt: number | null = null
  ended = false
  stopCalls: number[] = []
  start(when = 0) {
    this.startedAt = when
  }
  stop(when = 0) {
    this.stopCalls.push(when)
    this.stopAt = when
  }
}

export class FakeOscillator extends FakeSource {
  type = "sine"
  frequency = new FakeParam(440)
  detune = new FakeParam(0)
}

export class FakeBufferSource extends FakeSource {
  buffer: FakeBuffer | null = null
  loop = false
  playbackRate = new FakeParam(1)
}

export class FakeBuffer {
  private readonly data: Float32Array[]
  constructor(
    readonly length: number,
    readonly numberOfChannels = 1
  ) {
    this.data = Array.from(
      { length: numberOfChannels },
      () => new Float32Array(length)
    )
  }
  getChannelData(channel = 0) {
    return this.data[channel]
  }
}

export class FakeAudioContext {
  sampleRate = 8000
  state: "running" | "suspended" | "closed" = "running"
  destination = new FakeNode(this)
  created: FakeNode[] = []
  /** Mono buffers only: the shared noise buffer (Property 7). */
  buffersCreated = 0
  /** Multi-channel buffers: the generated reverb impulse response. */
  impulseBuffersCreated = 0
  private nowMs = 0
  private activeSources = new Set<FakeSource>()

  /** `tick(ms)` must advance the test's fake timers by `ms`. */
  constructor(private readonly tick: (ms: number) => void) {}

  get currentTime() {
    return this.nowMs / 1000
  }

  private register<T extends FakeNode>(node: T): T {
    this.created.push(node)
    if (node instanceof FakeSource) this.activeSources.add(node)
    return node
  }

  createGain() {
    return this.register(new FakeGain(this))
  }
  createOscillator() {
    return this.register(new FakeOscillator(this))
  }
  createBufferSource() {
    return this.register(new FakeBufferSource(this))
  }
  createBiquadFilter() {
    return this.register(new FakeBiquad(this))
  }
  createDynamicsCompressor() {
    return this.register(new FakeCompressor(this))
  }
  createStereoPanner() {
    return this.register(new FakePanner(this))
  }
  createConvolver() {
    return this.register(new FakeConvolver(this))
  }
  createBuffer(channels: number, length: number) {
    if (channels === 1) this.buffersCreated++
    else this.impulseBuffersCreated++
    return new FakeBuffer(length, channels)
  }

  async resume() {
    if (this.state !== "closed") this.state = "running"
  }
  async suspend() {
    if (this.state !== "closed") this.state = "suspended"
  }
  async close() {
    this.state = "closed"
  }

  /** Nodes created and not yet disconnected. */
  liveNodes(): FakeNode[] {
    return this.created.filter((n) => !n.disconnected)
  }

  /** Advances the audio clock and the fake timers in 10 ms steps. */
  advance(ms: number) {
    let left = ms
    while (left > 0) {
      const step = Math.min(10, left)
      this.nowMs += step
      this.fireEnded()
      this.tick(step)
      this.fireEnded()
      left -= step
    }
  }

  private fireEnded() {
    for (const s of [...this.activeSources]) {
      if (
        s.startedAt !== null &&
        s.stopAt !== null &&
        s.stopAt <= this.currentTime + 1e-9
      ) {
        s.ended = true
        this.activeSources.delete(s)
        s.onended?.()
      }
    }
  }
}

export function asAudioContext(ctx: FakeAudioContext): AudioContext {
  return ctx as unknown as AudioContext
}
