// Feature: ouija-board-behavior, Property 14: Cancellation leaves zero pending timers and performs no further effects
// **Validates: Requirements 9.5, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 17.10**
import * as fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createBoardSequenceDriver } from "@/lib/board/driver"
import { startRevealLoop } from "@/lib/board/reveal-schedule"
import { createTurnScope, type TurnScope } from "@/lib/board/turn-scope"

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

type Op =
  | { kind: "start"; answer: string }
  | { kind: "reveal" }
  | { kind: "submit" }
  | { kind: "unmount" }
  | { kind: "hide" }
  | { kind: "reshow" }
  | { kind: "advance"; ms: number }
  | { kind: "skip" }

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant("start" as const),
    answer: fc.constantFrom("YES", "NO", "HELLO", "GOODBYE"),
  }),
  fc.constant({ kind: "reveal" as const }),
  fc.constant({ kind: "submit" as const }),
  fc.constant({ kind: "unmount" as const }),
  fc.constant({ kind: "hide" as const }),
  fc.constant({ kind: "reshow" as const }),
  fc.record({
    kind: fc.constant("advance" as const),
    ms: fc.integer({ min: 0, max: 5000 }),
  }),
  fc.constant({ kind: "skip" as const })
)

/** Everything the component would own for one question. */
type Turn = {
  scope: TurnScope
  dead: boolean
  aborts: number
  text: string
  driver: ReturnType<typeof createBoardSequenceDriver>
}

describe("Cancellation (Property 14)", () => {
  it("leaves zero pending timers and performs no further effects", () => {
    fc.assert(
      fc.property(
        fc.array(opArb, { minLength: 1, maxLength: 40 }),
        fc.boolean(),
        (ops, reducedMotion) => {
          // Effects attributed to a scope that was already cancelled.
          const violations: string[] = []
          const turns: Turn[] = []

          function newTurn(): Turn {
            const scope = createTurnScope() // fresh scope per turn
            const turn: Turn = {
              scope,
              dead: false,
              aborts: 0,
              text: "the",
              driver: createBoardSequenceDriver(
                {
                  moveTo: () => note("moveTo"),
                  glow: () => note("glow"),
                  driftOff: () => note("driftOff"),
                  hesitate: () => note("hesitate"),
                },
                { sampleHesitationMs: () => 500 }
              ),
            }
            function note(what: string) {
              if (turn.dead) violations.push(`actuator ${what} after cancel`)
            }
            turn.driver.onFinished(() => note("finished listener"))
            scope.onSkip(() => note("skip listener"))
            // Stand-in for the in-flight ask request.
            scope.signal.addEventListener("abort", () => {
              turn.aborts += 1
            })
            turns.push(turn)
            return turn
          }

          function cancel(turn: Turn) {
            turn.scope.cancel()
            turn.dead = true
          }

          function expectDead(turn: Turn) {
            expect(turn.scope.cancelled).toBe(true)
            expect(turn.scope.signal.aborted).toBe(true)
            expect(turn.aborts).toBe(1)
            // Late registration is a no-op.
            expect(
              turn.scope.setTimeout(() => violations.push("late"), 1)
            ).toBe(-1)
          }

          function probeLateWork(turn: Turn) {
            // Effect re-run on a cancelled scope: nothing starts.
            turn.driver.play("YES", {
              reducedMotion,
              scope: turn.scope,
              hesitationMs: 500,
            })
            turn.driver.settle()
            const stop = startRevealLoop({
              scope: turn.scope,
              reducedMotion,
              getLatest: () => ({ text: turn.text, complete: false }),
              onReveal: () => violations.push("reveal after cancel"),
            })
            stop()
            turn.scope.skip()
            expect(vi.getTimerCount()).toBe(0)
          }

          function afterCancel(turn: Turn) {
            expectDead(turn)
            expect(vi.getTimerCount()).toBe(0)
            probeLateWork(turn)
            vi.advanceTimersByTime(60_000)
            expect(vi.getTimerCount()).toBe(0)
            expect(violations).toEqual([])
          }

          let current: Turn = newTurn()
          try {
            for (const op of ops) {
              switch (op.kind) {
                case "start":
                  if (!current.dead) {
                    current.driver.play(op.answer, {
                      reducedMotion,
                      scope: current.scope,
                      hesitationMs: 500,
                    })
                  }
                  break
                case "reveal":
                  if (!current.dead) {
                    const turn = current
                    startRevealLoop({
                      scope: turn.scope,
                      reducedMotion,
                      getLatest: () => ({ text: turn.text, complete: false }),
                      onReveal: () => {
                        if (turn.dead) violations.push("reveal after cancel")
                      },
                    })
                  }
                  break
                case "submit": {
                  // ask(): cancel the previous scope, then create a new one.
                  const previous = current
                  cancel(previous)
                  afterCancel(previous)
                  current = newTurn()
                  // The new scope is clean and its timers fire normally.
                  expect(vi.getTimerCount()).toBe(0)
                  expect(current.scope.cancelled).toBe(false)
                  let fired = false
                  const id = current.scope.setTimeout(() => {
                    fired = true
                  }, 1)
                  expect(id).toBeGreaterThan(0)
                  expect(vi.getTimerCount()).toBe(1)
                  vi.advanceTimersByTime(1)
                  expect(fired).toBe(true)
                  expect(vi.getTimerCount()).toBe(0)
                  break
                }
                case "unmount":
                case "hide":
                  cancel(current)
                  afterCancel(current)
                  break
                case "reshow":
                  if (current.dead) {
                    probeLateWork(current)
                    expect(current.aborts).toBe(1)
                  }
                  break
                case "advance":
                  current.text += " word"
                  vi.advanceTimersByTime(op.ms)
                  break
                case "skip":
                  if (!current.dead) {
                    current.scope.skip()
                    current.driver.settle()
                  }
                  break
              }
              if (current.dead) expect(vi.getTimerCount()).toBe(0)
              expect(violations).toEqual([])
            }
            // Cancelling every turn leaves exactly one abort each.
            for (const turn of turns) {
              cancel(turn)
              expect(turn.aborts).toBe(1)
            }
            expect(vi.getTimerCount()).toBe(0)
          } finally {
            for (const turn of turns) turn.scope.cancel()
            vi.clearAllTimers()
          }
        }
      ),
      { numRuns: 25 }
    )
  })
})
