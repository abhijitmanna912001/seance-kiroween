// Feature: spirit-voices (was ouija-board-behavior Property 18): the finished
// Board_Answer, and the plain farewell line, are announced through the
// accessible live region, visually hidden, and the paragraph is never shown.
// **Validates: Requirements 8.1, 8.2, 8.5, 9.1, 9.2 (spirit-voices); 14.1 (ouija-board-behavior)**
import * as fc from "fast-check"
import { act, createElement, useState } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Board } from "@/components/seance/board"
import {
  SeanceStreamContext,
  type SeanceStreamValue,
} from "@/components/seance/seance-stream-context"
import {
  BOARD_SPELLED_PREFIX,
  isValidBoardAnswer,
  selectBoardAnswer,
} from "@/lib/board/answer"
import { FAREWELL_TEXT } from "@/lib/board/farewell"
import {
  freshProgress,
  progressFor,
  stepProgress,
  type TurnProgress,
} from "@/lib/board/turn-progress"
import { createTurnScope, type TurnScope } from "@/lib/board/turn-scope"
import type { SessionStatus } from "@/lib/session/types"
import {
  initialStreamState,
  streamReducer,
  type StreamAction,
  type StreamState,
} from "@/lib/stream/live-exchange"

const NUM_RUNS = 25
// Longer than any Planchette sequence, including the GOODBYE hold.
const SETTLE_MS = 10 * 60 * 1000

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  vi.useRealTimers()
})

// Board_Answers exactly as the engine produces them.
const answerArb = fc
  .record({
    spiritId: fc.constantFrom("elder", "child", "sailor"),
    question: fc.string({ maxLength: 40 }),
    exchangeCount: fc.integer({ min: 0, max: 30 }),
    sessionStatus: fc.constantFrom("open", "closing", "closed"),
    previousBoardAnswer: fc.option(fc.constantFrom("YES", "NO", "MOON"), {
      nil: null,
    }),
    isClosingExchange: fc.boolean(),
  })
  .map((input) => selectBoardAnswer(input))

function liveState(answer: string | null, closing: boolean): StreamState {
  const actions: StreamAction[] = [
    { type: "open", question: "q", spiritId: "elder", spiritName: "Elder" },
    // SeanceClient drops invalid answers before they reach the reducer.
    ...(!isValidBoardAnswer(answer)
      ? []
      : [{ type: "board", answer } satisfies StreamAction]),
    { type: "done", exchangeId: "ex-1" },
    ...(closing
      ? [{ type: "final-board", answer: "GOODBYE" } satisfies StreamAction]
      : []),
  ]
  return actions.reduce(streamReducer, initialStreamState)
}

interface HarnessProps {
  state: StreamState
  turn: TurnScope | null
  reducedMotion: boolean
  sessionStatus: SessionStatus
  initialStatus: SessionStatus
  /** The client accepted a board frame at the start of the turn. */
  accepted: boolean
}

/** A small stand-in for SeanceClient's turn progress, using the real helpers. */
function Harness(props: HarnessProps) {
  const [stored, setStored] = useState<TurnProgress<TurnScope>>(() =>
    props.turn && props.accepted
      ? stepProgress(
          freshProgress<TurnScope>(null),
          props.turn,
          "board-accepted"
        )
      : freshProgress<TurnScope>(null)
  )
  const progress = progressFor(stored, props.turn)
  const turn = props.turn
  const value: SeanceStreamValue = {
    initial: {
      spiritId: "elder",
      spiritName: "Elder",
      status: props.initialStatus,
      veilThickness: 5,
      finalMessage: null,
      exchanges: [],
    },
    state: props.state,
    dispatch: () => {},
    sessionStatus: props.sessionStatus,
    veilThickness: 5,
    reducedMotion: props.reducedMotion,
    busy: false,
    error: null,
    refreshNotice: null,
    turn,
    answerPhase: progress.replyAnswer,
    goodbyeDone: progress.goodbyeDone,
    markAnswerFinished: (which) => {
      if (!turn) return
      setStored((prev) =>
        stepProgress(
          prev,
          turn,
          which === "reply" ? "reply-finished" : "goodbye-finished"
        )
      )
    },
    ask: async () => {},
  }
  return createElement(
    SeanceStreamContext.Provider,
    { value },
    createElement(Board)
  )
}

function inSrOnly(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.classList.contains("sr-only")) return true
  }
  return false
}

/** Every paragraph whose text starts with the board-spelled prefix. */
function labels(container: ParentNode): Element[] {
  return Array.from(container.querySelectorAll("p")).filter((p) =>
    (p.textContent ?? "").startsWith(BOARD_SPELLED_PREFIX)
  )
}

function farewells(container: ParentNode): Element[] {
  return Array.from(container.querySelectorAll("p")).filter(
    (p) => p.textContent === FAREWELL_TEXT
  )
}

async function mount(props: HarnessProps) {
  const host = document.createElement("div")
  document.body.append(host)
  const root: Root = createRoot(host)
  await act(async () => {
    root.render(createElement(Harness, props))
  })
  return {
    host,
    live: host.querySelector('[aria-live="polite"]'),
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    },
  }
}

describe("the live region announces the board answer (spirit-voices)", () => {
  it("exposes the finished Board_Answer once, visually hidden, and never shows the paragraph", async () => {
    await fc.assert(
      fc.asyncProperty(
        answerArb,
        fc.boolean(),
        fc.constantFrom<"natural" | "skip">("natural", "skip"),
        async (answer, reducedMotion, how) => {
          fc.pre(isValidBoardAnswer(answer) && answer !== "GOODBYE")
          vi.useFakeTimers()
          const turn = createTurnScope()
          const view = await mount({
            state: liveState(answer, false),
            turn,
            reducedMotion,
            sessionStatus: "open",
            initialStatus: "open",
            accepted: true,
          })
          try {
            expect(view.live).not.toBeNull()
            if (!view.live) return

            // While the planchette is still spelling: no announcement.
            expect(labels(view.host)).toHaveLength(0)

            if (how === "skip") {
              await act(async () => {
                turn.skip()
              })
            } else {
              await act(async () => {
                await vi.advanceTimersByTimeAsync(SETTLE_MS)
              })
            }

            const found = labels(view.live)
            expect(found).toHaveLength(1)
            expect(found[0].textContent).toBe(
              `${BOARD_SPELLED_PREFIX}${answer}`
            )
            // Visually hidden, not removed from the accessibility tree.
            expect(inSrOnly(found[0])).toBe(true)
            expect(found[0].closest("[hidden],[aria-hidden='true']")).toBeNull()
            // Exactly once on the whole screen, and never visible.
            expect(labels(view.host)).toHaveLength(1)
            for (const el of labels(view.host)) expect(inSrOnly(el)).toBe(true)
            // No paragraph and no farewell for an open session.
            expect(farewells(view.host)).toHaveLength(0)
            expect(view.live.textContent).toBe(
              `${BOARD_SPELLED_PREFIX}${answer}`
            )
          } finally {
            await view.unmount()
            turn.cancel()
            vi.useRealTimers()
          }
        }
      ),
      { numRuns: NUM_RUNS }
    )
  })

  it("announces GOODBYE and then the farewell line, only after GOODBYE finished", async () => {
    vi.useFakeTimers()
    const turn = createTurnScope()
    const view = await mount({
      state: liveState("YES", true),
      turn,
      reducedMotion: false,
      sessionStatus: "closing",
      initialStatus: "open",
      accepted: true,
    })
    try {
      if (!view.live) throw new Error("no live region")
      // Nothing yet: the reply sequence is still running.
      expect(labels(view.host)).toHaveLength(0)
      expect(farewells(view.host)).toHaveLength(0)

      // Step through time: finishing the reply sequence re-renders the board,
      // which then starts GOODBYE, so one big advance would not chain them.
      for (let i = 0; i < 40; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2_000)
        })
      }

      expect(labels(view.live).map((p) => p.textContent)).toEqual([
        `${BOARD_SPELLED_PREFIX}YES`,
        `${BOARD_SPELLED_PREFIX}GOODBYE`,
      ])
      const bye = farewells(view.live)
      expect(bye).toHaveLength(1)
      expect(inSrOnly(bye[0])).toBe(true)
      // Announced after the GOODBYE label, in document order.
      const paragraphs = Array.from(view.live.querySelectorAll("p"))
      expect(
        paragraphs.indexOf(bye[0] as HTMLParagraphElement)
      ).toBeGreaterThan(
        paragraphs.indexOf(labels(view.live)[1] as HTMLParagraphElement)
      )
      expect(view.live.textContent).not.toContain("waits in silence")
    } finally {
      await view.unmount()
      turn.cancel()
      vi.useRealTimers()
    }
  })

  it("announces the farewell at once when an ended session is loaded", async () => {
    for (const status of ["closing", "closed"] as const) {
      const view = await mount({
        state: initialStreamState,
        turn: null,
        reducedMotion: false,
        sessionStatus: status,
        initialStatus: status,
        accepted: false,
      })
      try {
        expect(farewells(view.host)).toHaveLength(1)
        expect(labels(view.host)).toHaveLength(0)
      } finally {
        await view.unmount()
      }
    }
  })

  it("renders no announcement for an invalid or absent Board_Answer", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<string | null>(
          null,
          "",
          "lowercase",
          "TOOLONGANSWERWORD",
          "THREE WORD ANSWER",
          "<B>"
        ),
        fc.boolean(),
        async (answer, reducedMotion) => {
          vi.useFakeTimers()
          const turn = createTurnScope()
          const view = await mount({
            state: liveState(answer, false),
            turn,
            reducedMotion,
            sessionStatus: "open",
            initialStatus: "open",
            accepted: false,
          })
          try {
            await act(async () => {
              await vi.advanceTimersByTimeAsync(SETTLE_MS)
            })
            await act(async () => {
              turn.skip()
            })
            expect(labels(view.host)).toHaveLength(0)
          } finally {
            await view.unmount()
            turn.cancel()
            vi.useRealTimers()
          }
        }
      ),
      { numRuns: NUM_RUNS }
    )
  })
})
