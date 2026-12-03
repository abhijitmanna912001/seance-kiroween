// Feature: ouija-board-behavior, Property 18: Finished Board_Answer is exposed to the accessible live region
// **Validates: Requirements 14.1**
import * as fc from "fast-check"
import { act, createElement } from "react"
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
import { createTurnScope } from "@/lib/board/turn-scope"
import {
  initialStreamState,
  streamReducer,
  type StreamAction,
  type StreamState,
} from "@/lib/stream/live-exchange"

const NUM_RUNS = 25
// Longer than any Planchette sequence plus the whole reply reveal.
const SETTLE_MS = 10 * 60 * 1000

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  vi.useRealTimers()
})

const replyArb = fc
  .array(fc.constantFrom("ash", "veil", "candle", "hush", "bone", "moth"), {
    minLength: 1,
    maxLength: 8,
  })
  .map((words) => words.join(" "))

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

function liveState(reply: string, answer: string | null): StreamState {
  const actions: StreamAction[] = [
    { type: "open", question: "q", spiritId: "elder", spiritName: "Elder" },
    // SeanceClient drops invalid answers before they reach the reducer.
    ...(!isValidBoardAnswer(answer)
      ? []
      : [{ type: "board", answer } satisfies StreamAction]),
    { type: "reply-chunk", chunk: reply },
    { type: "done", exchangeId: "ex-1" },
  ]
  return actions.reduce(streamReducer, initialStreamState)
}

function isVisible(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.hasAttribute("hidden")) return false
    if (node.getAttribute("aria-hidden") === "true") return false
    if (node.classList.contains("sr-only")) return false
  }
  return true
}

function labelsIn(container: ParentNode, answer: string): Element[] {
  const text = `${BOARD_SPELLED_PREFIX}${answer}`
  return Array.from(container.querySelectorAll("p")).filter(
    (p) => p.textContent === text
  )
}

function anyLabel(container: ParentNode): Element[] {
  return Array.from(container.querySelectorAll("p")).filter((p) =>
    (p.textContent ?? "").startsWith(BOARD_SPELLED_PREFIX)
  )
}

describe("Property 18: Board_Answer in the live region", () => {
  it("exposes the finished Board_Answer once, visibly, before the reply words", async () => {
    await fc.assert(
      fc.asyncProperty(
        answerArb,
        replyArb,
        fc.boolean(),
        fc.constantFrom<"natural" | "skip">("natural", "skip"),
        async (answer, reply, reducedMotion, how) => {
          vi.useFakeTimers()
          const turn = createTurnScope()
          const host = document.createElement("div")
          document.body.append(host)
          let root: Root | null = createRoot(host)
          try {
            const value: SeanceStreamValue = {
              initial: {
                spiritId: "elder",
                spiritName: "Elder",
                status: "open",
                veilThickness: 5,
                finalMessage: null,
                exchanges: [],
              },
              state: liveState(reply, answer),
              dispatch: () => {},
              sessionStatus: "open",
              veilThickness: 5,
              reducedMotion,
              busy: false,
              error: null,
              refreshNotice: null,
              turn,
              ask: async () => {},
            }
            await act(async () => {
              root?.render(
                createElement(
                  SeanceStreamContext.Provider,
                  { value },
                  createElement(Board)
                )
              )
            })

            const live = host.querySelector('[aria-live="polite"]')
            expect(live).not.toBeNull()
            if (!live) return

            // Before the sequence finished: no label.
            expect(anyLabel(host)).toHaveLength(0)

            if (how === "skip") {
              await act(async () => {
                turn.skip()
              })
            } else {
              await act(async () => {
                await vi.advanceTimersByTimeAsync(SETTLE_MS)
              })
            }

            const found = labelsIn(live, answer)
            expect(found).toHaveLength(1)
            expect(isVisible(found[0])).toBe(true)
            expect(anyLabel(host)).toHaveLength(1)
            // Exactly once in the region's accessible text.
            const text = live.textContent ?? ""
            const needle = `${BOARD_SPELLED_PREFIX}${answer}`
            expect(text.split(needle)).toHaveLength(2)

            // Before the reply's reveal words in document order.
            const paragraphs = Array.from(live.querySelectorAll("p"))
            const labelIndex = paragraphs.indexOf(
              found[0] as HTMLParagraphElement
            )
            const replyIndex = paragraphs.findIndex(
              (p) =>
                p !== found[0] &&
                p.querySelector("span") !== null &&
                p.textContent !== ""
            )
            expect(labelIndex).toBeGreaterThanOrEqual(0)
            if (replyIndex !== -1) expect(labelIndex).toBeLessThan(replyIndex)
          } finally {
            await act(async () => {
              root?.unmount()
            })
            root = null
            host.remove()
            turn.cancel()
            vi.useRealTimers()
          }
        }
      ),
      { numRuns: NUM_RUNS }
    )
  })

  it("renders no label for an invalid or absent Board_Answer", async () => {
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
        replyArb,
        fc.boolean(),
        async (answer, reply, reducedMotion) => {
          vi.useFakeTimers()
          const turn = createTurnScope()
          const host = document.createElement("div")
          document.body.append(host)
          const root = createRoot(host)
          try {
            const value: SeanceStreamValue = {
              initial: {
                spiritId: "elder",
                spiritName: "Elder",
                status: "open",
                veilThickness: 5,
                finalMessage: null,
                exchanges: [],
              },
              // Invalid answers are filtered out, as SeanceClient does.
              state: liveState(reply, answer),
              dispatch: () => {},
              sessionStatus: "open",
              veilThickness: 5,
              reducedMotion,
              busy: false,
              error: null,
              refreshNotice: null,
              turn,
              ask: async () => {},
            }
            await act(async () => {
              root.render(
                createElement(
                  SeanceStreamContext.Provider,
                  { value },
                  createElement(Board)
                )
              )
            })
            await act(async () => {
              await vi.advanceTimersByTimeAsync(SETTLE_MS)
            })
            await act(async () => {
              turn.skip()
            })
            expect(anyLabel(host)).toHaveLength(0)
          } finally {
            await act(async () => {
              root.unmount()
            })
            host.remove()
            turn.cancel()
            vi.useRealTimers()
          }
        }
      ),
      { numRuns: NUM_RUNS }
    )
  })
})
