import { act, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Board } from "@/components/seance/board"
import {
  SeanceStreamContext,
  type SeanceStreamValue,
} from "@/components/seance/seance-stream-context"
import {
  SoundContext,
  type SoundContextValue,
} from "@/components/sound/sound-provider"
import { buildSequence } from "@/lib/board/sequence"
import {
  HESITATION_MAX_MS,
  HESITATION_MIN_MS,
  computeSequenceTiming,
} from "@/lib/board/timing"
import { createTurnScope, type TurnScope } from "@/lib/board/turn-scope"
import type { AmbientSoundHandle } from "@/lib/sound/engine"
import type { StreamState } from "@/lib/stream/live-exchange"
import type { SessionStatus } from "@/lib/session/types"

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

interface Scene {
  answer: string | null
  veil: number
  status: SessionStatus
  turn: TurnScope | null
}

function liveState(answer: string | null): StreamState {
  return {
    live: answer
      ? {
          question: "Is anyone there?",
          spiritId: "elder",
          spiritName: "Elder",
          reply: "",
          phase: "streaming",
          exchangeId: null,
          boardAnswer: answer,
        }
      : null,
    finalText: "",
    finalBoardAnswer: null,
  }
}

function setup(scene: Scene) {
  const engine = spyEngine()
  const sound: SoundContextValue = {
    preference: "on",
    audioActive: true,
    audioAvailable: true,
    setPreference() {},
    notifyGesture() {},
    engineRef: { current: engine },
  }
  function tree(s: Scene): ReactNode {
    const value: SeanceStreamValue = {
      initial: {
        spiritId: "elder",
        spiritName: "Elder",
        status: s.status,
        veilThickness: s.veil,
        finalMessage: null,
        exchanges: [],
      },
      state: liveState(s.answer),
      dispatch: () => {},
      sessionStatus: s.status,
      veilThickness: s.veil,
      reducedMotion: false,
      busy: false,
      error: null,
      refreshNotice: null,
      turn: s.turn,
      answerPhase: s.answer ? "spelling" : "none",
      goodbyeDone: false,
      markAnswerFinished: () => {},
      ask: async () => {},
    }
    return (
      <SoundContext.Provider value={sound}>
        <SeanceStreamContext.Provider value={value}>
          <Board />
        </SeanceStreamContext.Provider>
      </SoundContext.Provider>
    )
  }
  const view = render(tree(scene))
  return {
    engine: engine as Spy,
    update: async (next: Scene) => {
      await act(async () => {
        view.rerender(tree(next))
      })
    },
  }
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe("Board sound wiring", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Hesitation sampler: Math.random() = 0 gives HESITATION_MIN_MS.
    vi.spyOn(Math, "random").mockReturnValue(0)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("reports hesitation, glides and dwells with the schedule's durations", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "YES",
      veil: 100,
      status: "open",
      turn,
    })
    await advance(10_000)
    const events = buildSequence("YES", {
      reducedMotion: false,
      hesitationMs: HESITATION_MIN_MS,
    })
    const glides = events.filter((e) => e.kind === "glide")
    const dwells = events.filter((e) => e.kind === "dwell")
    expect(engine.playHesitation.mock.calls).toEqual([[HESITATION_MIN_MS]])
    // One glide, from the rest position (50, 43) to YES at (15, 13).
    expect(glides).toHaveLength(1)
    expect(engine.playSlide).toHaveBeenCalledTimes(1)
    const [slideMs, slideOptions] = engine.playSlide.mock.calls[0]
    expect(slideMs).toBe(glides[0].durationMs)
    expect(slideOptions?.x).toBe(15)
    expect(slideOptions?.distance).toBeCloseTo(46.1, 1)
    expect(engine.playChime.mock.calls).toEqual(
      dwells.map((e) => [e.durationMs])
    )
    expect(engine.playWordTick).not.toHaveBeenCalled()
  })

  it("starts the riser with the planned length and plays the impact once, when the word lands", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "YES",
      veil: 100,
      status: "open",
      turn,
    })
    // The plan is made when the sequence starts, with the middle hesitation.
    expect(engine.playRiser).toHaveBeenCalledTimes(1)
    const planned = computeSequenceTiming("YES", {
      reducedMotion: false,
      hesitationMs: (HESITATION_MIN_MS + HESITATION_MAX_MS) / 2,
    }).totalMs
    expect(engine.playRiser).toHaveBeenCalledWith(planned)
    expect(engine.playImpact).not.toHaveBeenCalled()
    await advance(10_000)
    expect(engine.playImpact).toHaveBeenCalledTimes(1)
  })
  it("a skipped answer plays no impact", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "YES",
      veil: 100,
      status: "open",
      turn,
    })
    await advance(300)
    await act(async () => {
      turn.skip()
    })
    await advance(15_000)
    expect(engine.playImpact).not.toHaveBeenCalled()
  })
  it("GOODBYE ends with the tape stop and toll at the drift-off, not before", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "GOODBYE",
      veil: 0,
      status: "closing",
      turn,
    })
    await advance(500)
    expect(engine.playGoodbye).not.toHaveBeenCalled()
    await advance(15_000)
    expect(engine.playImpact).toHaveBeenCalledTimes(1)
    expect(engine.playGoodbye).toHaveBeenCalledTimes(1)
  })
  it("plays nothing for a word pause", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "THE TIDE",
      veil: 100,
      status: "open",
      turn,
    })
    await advance(15_000)
    const events = buildSequence("THE TIDE", {
      reducedMotion: false,
      hesitationMs: HESITATION_MIN_MS,
    })
    expect(events.some((e) => e.kind === "wordPause")).toBe(true)
    expect(engine.playSlide).toHaveBeenCalledTimes(
      events.filter((e) => e.kind === "glide").length
    )
    expect(engine.playChime).toHaveBeenCalledTimes(
      events.filter((e) => e.kind === "dwell").length
    )
    expect(engine.playHesitation).toHaveBeenCalledTimes(1)
  })

  it("skip releases Event_Sounds once and plays nothing more", async () => {
    const turn = createTurnScope()
    const { engine } = setup({
      answer: "YES",
      veil: 100,
      status: "open",
      turn,
    })
    await advance(1000)
    expect(engine.playHesitation).toHaveBeenCalledTimes(1)
    const before = {
      slide: engine.playSlide.mock.calls.length,
      chime: engine.playChime.mock.calls.length,
    }
    await act(async () => {
      turn.skip()
    })
    expect(engine.releaseEventSounds.mock.calls).toEqual([["skip"]])
    await advance(15_000)
    expect(engine.playSlide).toHaveBeenCalledTimes(before.slide)
    expect(engine.playChime).toHaveBeenCalledTimes(before.chime)
    expect(engine.playHesitation).toHaveBeenCalledTimes(1)
    expect(engine.playWordTick).not.toHaveBeenCalled()
  })

  it("a veil drop across 50 and 20 plays two creaks", async () => {
    const turn = createTurnScope()
    const scene: Scene = { answer: null, veil: 100, status: "open", turn }
    const { engine, update } = setup(scene)
    expect(engine.playCreak).not.toHaveBeenCalled()
    await update({ ...scene, veil: 15 })
    expect(engine.playCreak).toHaveBeenCalledTimes(2)
    expect(engine.setVeil).toHaveBeenLastCalledWith(15)
  })

  it("a closed session plays nothing", async () => {
    const { engine } = setup({
      answer: null,
      veil: 0,
      status: "closed",
      turn: null,
    })
    await advance(10_000)
    expect(engine.playHesitation).not.toHaveBeenCalled()
    expect(engine.playSlide).not.toHaveBeenCalled()
    expect(engine.playChime).not.toHaveBeenCalled()
    expect(engine.playWordTick).not.toHaveBeenCalled()
    expect(engine.playCreak).not.toHaveBeenCalled()
    expect(engine.playGoodbye).not.toHaveBeenCalled()
    expect(engine.setVeil).not.toHaveBeenCalled()
    expect(engine.setHeartbeatActive).not.toHaveBeenCalledWith(true)
  })
})
