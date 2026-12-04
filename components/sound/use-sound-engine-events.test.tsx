import { renderHook } from "@testing-library/react"
import fc from "fast-check"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  SoundContext,
  type SoundContextValue,
} from "@/components/sound/sound-provider"
import {
  useSoundEngineEvents,
  type BoardSoundEvent,
} from "@/components/sound/use-sound-engine-events"
import { createTurnScope, type TurnScope } from "@/lib/board/turn-scope"
import type { AmbientSoundHandle } from "@/lib/sound/engine"

function spyEngine() {
  return {
    setVeil: vi.fn(),
    playHesitation: vi.fn(),
    playSlide: vi.fn(),
    playChime: vi.fn(),
    playWordTick: vi.fn(),
    playCreak: vi.fn(),
    setHeartbeatActive: vi.fn(),
    playRiser: vi.fn(),
    playImpact: vi.fn(),
    playGoodbye: vi.fn(),
    closingFade: vi.fn(),
    releaseEventSounds: vi.fn(),
    fadeIn: vi.fn(),
    fadeOut: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  } satisfies AmbientSoundHandle
}
type Spy = ReturnType<typeof spyEngine>

const PLAY_METHODS = [
  "playHesitation",
  "playSlide",
  "playChime",
  "playWordTick",
  "playRiser",
  "playImpact",
] as const

function setup(
  options: {
    engine?: Spy | null
    audioActive?: boolean
    turn?: TurnScope | null
    veilThickness?: number
    closing?: boolean
    closed?: boolean
  } = {}
) {
  const engine = options.engine === undefined ? spyEngine() : options.engine
  const value: SoundContextValue = {
    preference: "on",
    audioActive: options.audioActive ?? true,
    audioAvailable: true,
    setPreference() {},
    notifyGesture() {},
    engineRef: { current: engine },
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
  )
  const counter = { renders: 0 }
  const initialProps = {
    veilThickness: options.veilThickness ?? 100,
    closing: options.closing ?? false,
    turn: options.turn === undefined ? createTurnScope() : options.turn,
    closed: options.closed,
  }
  const hook = renderHook(
    (props: typeof initialProps) => {
      counter.renders++
      return useSoundEngineEvents(props)
    },
    { wrapper, initialProps }
  )
  return { engine, counter, initialProps, ...hook }
}

const totalPlays = (engine: Spy) =>
  PLAY_METHODS.reduce((n, m) => n + engine[m].mock.calls.length, 0)

describe("useSoundEngineEvents", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("passes the planchette position and distance of a glide to the slide", () => {
    const { engine, result } = setup()
    result.current.reportBoardEvent({
      type: "glide",
      durationMs: 600,
      x: 15,
      distance: 46,
    })
    expect(engine!.playSlide).toHaveBeenCalledWith(600, {
      x: 15,
      distance: 46,
    })
  })
  it("forwards board events to the matching engine methods without re-rendering", () => {
    const { engine, counter, result } = setup()
    const before = counter.renders
    for (let i = 0; i < 50; i++) {
      result.current.reportBoardEvent({ type: "hesitate", durationMs: 700 })
      result.current.reportBoardEvent({ type: "glide", durationMs: 900 })
      result.current.reportBoardEvent({ type: "glow", durationMs: 400 })
      result.current.reportBoardEvent({ type: "word" })
    }
    expect(counter.renders).toBe(before)
    expect(engine!.playHesitation).toHaveBeenCalledWith(700)
    expect(engine!.playSlide).toHaveBeenCalledWith(900)
    expect(engine!.playChime).toHaveBeenCalledWith(400)
    expect(engine!.playWordTick).toHaveBeenCalledTimes(50)
  })

  it("is a no-op with a null engine or while audio is inactive", () => {
    const none = setup({ engine: null })
    expect(() => {
      none.result.current.reportBoardEvent({ type: "glide", durationMs: 100 })
      none.result.current.reportBoardEvent({ type: "drift-off" })
    }).not.toThrow()
    const idle = setup({ audioActive: false })
    idle.result.current.reportBoardEvent({ type: "glow" })
    idle.result.current.reportBoardEvent({ type: "drift-off" })
    expect(totalPlays(idle.engine!)).toBe(0)
    expect(idle.engine!.playGoodbye).not.toHaveBeenCalled()
  })

  it("on skip, releases over the skip fade once and plays nothing extra", () => {
    const turn = createTurnScope()
    const { engine, result } = setup({ turn })
    result.current.reportBoardEvent({ type: "glide", durationMs: 900 })
    expect(engine!.playSlide).toHaveBeenCalledTimes(1)
    turn.skip()
    expect(engine!.releaseEventSounds).toHaveBeenCalledTimes(1)
    expect(engine!.releaseEventSounds).toHaveBeenCalledWith("skip")
    // The settle calls after a skip.
    result.current.reportBoardEvent({ type: "glide", durationMs: 0 })
    result.current.reportBoardEvent({ type: "glow" })
    result.current.reportBoardEvent({ type: "word" })
    result.current.reportBoardEvent({ type: "hesitate", durationMs: 500 })
    expect(engine!.playSlide).toHaveBeenCalledTimes(1)
    expect(engine!.playChime).not.toHaveBeenCalled()
    expect(engine!.playWordTick).not.toHaveBeenCalled()
    expect(engine!.playHesitation).not.toHaveBeenCalled()
    // A skipped answer plans no riser and plays no impact.
    result.current.reportBoardEvent({ type: "answer-plan", durationMs: 4000 })
    result.current.reportBoardEvent({ type: "land" })
    expect(engine!.playRiser).not.toHaveBeenCalled()
    expect(engine!.playImpact).not.toHaveBeenCalled()
    // A skipped GOODBYE still ends with the tape stop and the toll.
    result.current.reportBoardEvent({ type: "drift-off" })
    expect(engine!.playGoodbye).toHaveBeenCalledTimes(1)
  })

  it("on cancel, releases within the cancel window and drops later events", () => {
    const turn = createTurnScope()
    const { engine, result } = setup({ turn })
    turn.cancel()
    expect(engine!.releaseEventSounds).toHaveBeenCalledWith("cancel")
    result.current.reportBoardEvent({ type: "glow" })
    result.current.reportBoardEvent({ type: "word" })
    expect(totalPlays(engine!)).toBe(0)
  })

  it("releases with cancel when the turn changes, and plays for the new turn", () => {
    const first = createTurnScope()
    const { engine, result, rerender, initialProps } = setup({ turn: first })
    engine!.releaseEventSounds.mockClear()
    const second = createTurnScope()
    rerender({ ...initialProps, turn: second })
    expect(engine!.releaseEventSounds).toHaveBeenCalledWith("cancel")
    result.current.reportBoardEvent({ type: "glow" })
    expect(engine!.playChime).toHaveBeenCalledTimes(1)
  })

  it("plays no Event_Sound without a turn", () => {
    const { engine, result } = setup({ turn: null })
    result.current.reportBoardEvent({ type: "glow" })
    expect(totalPlays(engine!)).toBe(0)
  })

  it("drops Event_Sounds after drift-off until the next turn", () => {
    const first = createTurnScope()
    const { engine, result, rerender, initialProps } = setup({ turn: first })
    result.current.reportBoardEvent({ type: "drift-off" })
    expect(engine!.playGoodbye).toHaveBeenCalledTimes(1)
    result.current.reportBoardEvent({ type: "glow" })
    result.current.reportBoardEvent({ type: "word" })
    expect(totalPlays(engine!)).toBe(0)
    rerender({ ...initialProps, turn: createTurnScope() })
    result.current.reportBoardEvent({ type: "glow" })
    expect(engine!.playChime).toHaveBeenCalledTimes(1)
  })

  it("never lets an engine error out", () => {
    const engine = spyEngine()
    const boom = () => {
      throw new Error("audio failed")
    }
    for (const key of Object.keys(engine) as (keyof Spy)[]) {
      ;(engine[key] as ReturnType<typeof vi.fn>).mockImplementation(boom)
    }
    const turn = createTurnScope()
    const { result } = setup({ engine, turn })
    const events: BoardSoundEvent[] = [
      { type: "hesitate", durationMs: 1 },
      { type: "glide", durationMs: 1 },
      { type: "glow" },
      { type: "word" },
      { type: "answer-plan", durationMs: 1000 },
      { type: "land" },
      { type: "drift-off" },
    ]
    for (const e of events) {
      expect(() => result.current.reportBoardEvent(e)).not.toThrow()
    }
    expect(() => turn.skip()).not.toThrow()
    expect(() => turn.cancel()).not.toThrow()
  })

  it("starts the riser on the answer plan and plays the impact on landing", () => {
    const { engine, result } = setup()
    result.current.reportBoardEvent({ type: "answer-plan", durationMs: 3200 })
    expect(engine!.playRiser).toHaveBeenCalledWith(3200)
    expect(engine!.playImpact).not.toHaveBeenCalled()
    result.current.reportBoardEvent({ type: "land" })
    expect(engine!.playImpact).toHaveBeenCalledTimes(1)
  })
  it("plays nothing at the start of closing: GOODBYE waits for the drift-off", () => {
    const mounted = setup({ closing: true, turn: createTurnScope() })
    expect(mounted.engine!.playGoodbye).not.toHaveBeenCalled()
    const t = setup({ closing: false })
    t.rerender({ ...t.initialProps, closing: true })
    expect(t.engine!.playGoodbye).not.toHaveBeenCalled()
    t.result.current.reportBoardEvent({ type: "drift-off" })
    expect(t.engine!.playGoodbye).toHaveBeenCalledTimes(1)
  })
  it("sets the veil, plays one creak per crossing and none for a rise", () => {
    const t = setup({ veilThickness: 60 })
    expect(t.engine!.setVeil).toHaveBeenLastCalledWith(60)
    expect(t.engine!.playCreak).not.toHaveBeenCalled()
    t.rerender({ ...t.initialProps, veilThickness: 40 })
    expect(t.engine!.playCreak).toHaveBeenCalledTimes(1)
    t.rerender({ ...t.initialProps, veilThickness: 10 })
    expect(t.engine!.playCreak).toHaveBeenCalledTimes(2)
    expect(t.engine!.setHeartbeatActive).toHaveBeenLastCalledWith(true)
    t.rerender({ ...t.initialProps, veilThickness: 80 })
    expect(t.engine!.playCreak).toHaveBeenCalledTimes(2)
    expect(t.engine!.setHeartbeatActive).toHaveBeenLastCalledWith(false)
  })

  it("plays both creaks when one change crosses 50 and 20", () => {
    const t = setup({ veilThickness: 60 })
    t.rerender({ ...t.initialProps, veilThickness: 10 })
    expect(t.engine!.playCreak).toHaveBeenCalledTimes(2)
  })

  it("keeps a closed session quiet: no heartbeat, ambient faded", () => {
    const t = setup({
      veilThickness: 0,
      closing: false,
      closed: true,
      turn: null,
    })
    expect(t.engine!.setHeartbeatActive).toHaveBeenLastCalledWith(false)
    expect(t.engine!.closingFade).toHaveBeenCalled()
    expect(t.engine!.playGoodbye).not.toHaveBeenCalled()
    expect(t.engine!.playCreak).not.toHaveBeenCalled()
  })

  // Feature: seance-sound-design, hook gating: after skip or cancel no
  // Event_Sound is requested, whatever the event order.
  it("never plays an Event_Sound after skip or cancel, for any event sequence", () => {
    const eventArb: fc.Arbitrary<BoardSoundEvent> = fc.oneof(
      fc.record({
        type: fc.constant("hesitate" as const),
        durationMs: fc.integer({ min: -5, max: 1500 }),
      }),
      fc.record({
        type: fc.constant("glide" as const),
        durationMs: fc.integer({ min: -5, max: 1500 }),
      }),
      fc.record({
        type: fc.constant("glow" as const),
        durationMs: fc.option(fc.integer({ min: 0, max: 900 }), {
          nil: undefined,
        }),
      }),
      fc.constant<BoardSoundEvent>({ type: "word" }),
      fc.record({
        type: fc.constant("answer-plan" as const),
        durationMs: fc.integer({ min: 0, max: 9000 }),
      }),
      fc.constant<BoardSoundEvent>({ type: "land" }),
      fc.constant<BoardSoundEvent>({ type: "drift-off" })
    )
    fc.assert(
      fc.property(
        fc.array(eventArb, { maxLength: 40 }),
        fc.constantFrom("skip", "cancel"),
        (events, how) => {
          const turn = createTurnScope()
          const { engine, result, unmount } = setup({ turn })
          turn[how]()
          for (const e of events) result.current.reportBoardEvent(e)
          const plays = totalPlays(engine!)
          const fades = engine!.playGoodbye.mock.calls.length
          unmount()
          expect(plays).toBe(0)
          // A skipped turn still fades on drift-off; a cancelled one does not.
          const drifts = events.filter((e) => e.type === "drift-off").length
          expect(fades).toBe(how === "skip" && drifts > 0 ? drifts : 0)
        }
      ),
      { numRuns: 25 }
    )
  })
})
