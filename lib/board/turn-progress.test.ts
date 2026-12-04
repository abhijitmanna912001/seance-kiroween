// Feature: spirit-voices, Group 2: turn progress of the board answer
// **Validates: Requirements 7.6, 9.4**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import {
  freshProgress,
  progressFor,
  stepProgress,
  type TurnProgress,
  type TurnProgressEvent,
} from "@/lib/board/turn-progress"

type Turn = { id: number }
const turnA: Turn = { id: 1 }
const turnB: Turn = { id: 2 }
const events: readonly TurnProgressEvent[] = [
  "board-accepted",
  "reply-finished",
  "goodbye-finished",
]

describe("turn progress", () => {
  it("starts empty for a turn", () => {
    expect(freshProgress(turnA)).toEqual({
      turn: turnA,
      replyAnswer: "none",
      goodbyeDone: false,
    })
  })

  it("walks none, spelling, done", () => {
    let p: TurnProgress<Turn> = freshProgress<Turn>(null)
    p = stepProgress(p, turnA, "board-accepted")
    expect(p.replyAnswer).toBe("spelling")
    p = stepProgress(p, turnA, "reply-finished")
    expect(p.replyAnswer).toBe("done")
    p = stepProgress(p, turnA, "goodbye-finished")
    expect(p.goodbyeDone).toBe(true)
  })

  it("a late board frame cannot reopen a finished answer", () => {
    let p = stepProgress(freshProgress<Turn>(null), turnA, "reply-finished")
    p = stepProgress(p, turnA, "board-accepted")
    expect(p.replyAnswer).toBe("done")
  })

  it("a failed stream (reply-finished without a board frame) ends in done", () => {
    const p = stepProgress(freshProgress<Turn>(null), turnA, "reply-finished")
    expect(p.replyAnswer).toBe("done")
  })

  it("a new turn starts clean and the old progress is ignored", () => {
    const old = stepProgress(
      stepProgress(freshProgress<Turn>(null), turnA, "board-accepted"),
      turnA,
      "goodbye-finished"
    )
    expect(progressFor(old, turnB)).toEqual(freshProgress(turnB))
    const next = stepProgress(old, turnB, "board-accepted")
    expect(next).toEqual({
      turn: turnB,
      replyAnswer: "spelling",
      goodbyeDone: false,
    })
  })

  it("property: phase never moves backwards within a turn, and progress never leaks between turns", () => {
    const rank = { none: 0, spelling: 1, done: 2 } as const
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), fc.constantFrom(...events)), {
          maxLength: 30,
        }),
        (steps) => {
          let p = freshProgress<Turn>(null)
          for (const [useA, event] of steps) {
            const turn = useA ? turnA : turnB
            const before = progressFor(p, turn)
            p = stepProgress(p, turn, event)
            expect(p.turn).toBe(turn)
            expect(rank[p.replyAnswer]).toBeGreaterThanOrEqual(
              rank[before.replyAnswer]
            )
            if (before.goodbyeDone) expect(p.goodbyeDone).toBe(true)
          }
        }
      )
    )
  })
})
