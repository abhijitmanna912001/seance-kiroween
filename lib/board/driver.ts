import { letterToPosition, type SlotKey } from "@/lib/board/layout"
import { buildSequence } from "@/lib/board/sequence"
import {
  GOODBYE_HOLD_MS,
  HESITATION_MAX_MS,
  HESITATION_MIN_MS,
} from "@/lib/board/timing"
import type { TurnScope } from "@/lib/board/turn-scope"

/** What the driver can do to the board. The React side implements it. */
export interface BoardActuator {
  moveTo(position: { x: number; y: number }, durationMs?: number): void
  glow(key: SlotKey, durationMs?: number): void
  driftOff(): void
  /** The slow hesitation wobble before the first glide. */
  hesitate(durationMs: number): void
}

export interface BoardPlayOptions {
  reducedMotion: boolean
  scope: TurnScope
  /** Fixed hesitation in ms. When omitted, the driver's sampler is used. */
  hesitationMs?: number
}

export interface BoardSequenceDriver {
  /**
   * Starts a sequence. A sequence still running is cancelled first. Does
   * nothing when `scope` is already cancelled.
   */
  play(boardAnswer: string, options: BoardPlayOptions): void
  /**
   * Jumps to the final state. Idempotent. Never aborts anything. Does nothing
   * once the scope of the latest play is cancelled.
   */
  settle(): void
  isFinished(): boolean
  /** Subscribes to sequence completion. Returns an unsubscribe function. */
  onFinished(listener: () => void): () => void
}

export interface BoardSequenceDriverOptions {
  /** Replaces the default random hesitation sampler (tests inject this). */
  sampleHesitationMs?: () => number
}

/** The only place in the board code that uses randomness. */
function defaultSampleHesitationMs(): number {
  return (
    HESITATION_MIN_MS + Math.random() * (HESITATION_MAX_MS - HESITATION_MIN_MS)
  )
}

export function createBoardSequenceDriver(
  actuator: BoardActuator,
  options: BoardSequenceDriverOptions = {}
): BoardSequenceDriver {
  const sampleHesitationMs =
    options.sampleHesitationMs ?? defaultSampleHesitationMs
  const listeners = new Set<() => void>()

  // Incremented by every play. Timers of an older run check it and do nothing.
  let runId = 0
  let finished = false
  let driftPending = false
  let finalKey: SlotKey | null = null
  // The scope of the latest play, so settle can honor a cancellation.
  let currentScope: TurnScope | null = null

  function notifyFinished() {
    for (const listener of [...listeners]) listener()
  }

  function finish(isGoodbye: boolean, scope: TurnScope, token: number) {
    finished = true
    driftPending = isGoodbye
    if (isGoodbye) {
      scope.setTimeout(() => {
        if (token !== runId || !driftPending) return
        driftPending = false
        actuator.driftOff()
      }, GOODBYE_HOLD_MS)
    }
    notifyFinished()
  }

  return {
    play(boardAnswer, { reducedMotion, scope, hesitationMs }) {
      // A cancelled turn is never started or resumed (for example when a
      // route hidden by Activity becomes visible again and effects re-run).
      if (scope.cancelled) return
      currentScope = scope
      const token = ++runId
      finished = false
      driftPending = false
      finalKey = null

      const sampled = reducedMotion ? 0 : (hesitationMs ?? sampleHesitationMs())
      const events = buildSequence(boardAnswer, {
        reducedMotion,
        hesitationMs: sampled,
      })
      const isGoodbye = boardAnswer === "GOODBYE"

      for (const event of events) {
        if (event.kind === "glide" || event.kind === "dwell") {
          finalKey = event.target
        }
      }

      for (const event of events) {
        scope.setTimeout(() => {
          if (token !== runId || finished) return
          switch (event.kind) {
            case "hesitate":
              actuator.hesitate(event.durationMs)
              break
            case "glide": {
              const position = letterToPosition(event.target)
              if (position.kind === "slot") {
                actuator.moveTo(position, event.durationMs)
              }
              break
            }
            case "dwell":
              actuator.glow(event.target, event.durationMs)
              break
            case "wordPause":
              break
            case "rest":
              finish(isGoodbye, scope, token)
              break
          }
        }, event.atMs)
      }
    },

    settle() {
      if (currentScope?.cancelled) return
      if (finished) {
        // Skip clears the scope's timers, which would strand a pending
        // goodbye hold. Drift off now instead, without the hold.
        if (driftPending) {
          driftPending = false
          actuator.driftOff()
        }
        return
      }
      if (runId === 0) return // nothing was ever played
      const isGoodbye = finalKey === "GOODBYE"
      if (finalKey !== null) {
        const position = letterToPosition(finalKey)
        if (position.kind === "slot") actuator.moveTo(position, 0)
        actuator.glow(finalKey)
      }
      finished = true
      driftPending = false
      if (isGoodbye) actuator.driftOff()
      notifyFinished()
    },

    isFinished() {
      return finished
    },

    onFinished(listener) {
      listeners.add(listener)
      // Already finished: report it now so a late subscriber is not stuck.
      if (finished) listener()
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
