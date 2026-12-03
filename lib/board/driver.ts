import {
  letterToPosition,
  REST_POSITION,
  type SlotKey,
} from "@/lib/board/layout"
import {
  BOARD_REVEAL_DELAY_MS,
  GOODBYE_HOLD_MS,
  REST_AFTER_MS,
} from "@/lib/board/timing"

/** What the driver can do to the board. The React side implements it. */
export interface BoardActuator {
  moveTo(position: { x: number; y: number }): void
  glow(key: SlotKey): void
  driftOff(): void
}

export interface BoardDriver {
  /** Appends newly received characters to the reveal queue. */
  push(text: string): void
  /** Drops queued characters, for example when a new reply begins. */
  reset(): void
  /** The session closed. Says goodbye once the queue has drained. */
  closed(): void
  dispose(): void
}

export interface BoardDriverOptions {
  delayMs?: number
  restAfterMs?: number
  goodbyeHoldMs?: number
}

const LETTER = /^\p{L}$/u

/**
 * Reveals characters one per `delayMs`, the same cadence the server paces
 * them at. Characters that are not on the board (spaces, punctuation) use up
 * their beat but leave the planchette where it is. After a quiet spell the
 * planchette returns to rest. A completed word "yes" or "no" also visits the
 * YES or NO corner.
 */
export function createBoardDriver(
  actuator: BoardActuator,
  options: BoardDriverOptions = {}
): BoardDriver {
  const delayMs = options.delayMs ?? BOARD_REVEAL_DELAY_MS
  const restAfterMs = options.restAfterMs ?? REST_AFTER_MS
  const goodbyeHoldMs = options.goodbyeHoldMs ?? GOODBYE_HOLD_MS

  let queue: string[] = []
  let timer: ReturnType<typeof setTimeout> | null = null
  let restTimer: ReturnType<typeof setTimeout> | null = null
  let goodbyeTimer: ReturnType<typeof setTimeout> | null = null
  let word = ""
  let isClosed = false
  let saidGoodbye = false

  function clearRest() {
    if (restTimer !== null) clearTimeout(restTimer)
    restTimer = null
  }

  function visit(key: string) {
    const position = letterToPosition(key)
    if (position.kind !== "slot") return
    actuator.moveTo(position)
    actuator.glow(position.key)
  }

  function reveal(char: string) {
    clearRest()
    const position = letterToPosition(char)
    if (position.kind === "slot") {
      word = LETTER.test(char) ? word + char : ""
      visit(char)
      return
    }
    const finished = word.toUpperCase()
    word = ""
    if (finished === "YES" || finished === "NO") visit(finished)
  }

  function farewell() {
    if (saidGoodbye) return
    saidGoodbye = true
    clearRest()
    visit("GOODBYE")
    goodbyeTimer = setTimeout(() => actuator.driftOff(), goodbyeHoldMs)
  }

  function onIdle() {
    if (isClosed) {
      farewell()
      return
    }
    restTimer = setTimeout(() => {
      restTimer = null
      actuator.moveTo(REST_POSITION)
    }, restAfterMs)
  }

  function step() {
    const char = queue.shift()
    if (char === undefined) {
      timer = null
      onIdle()
      return
    }
    reveal(char)
    timer = setTimeout(step, delayMs)
  }

  return {
    push(text) {
      if (text.length === 0) return
      queue.push(...Array.from(text))
      if (timer === null) step()
    },
    reset() {
      queue = []
      word = ""
    },
    closed() {
      isClosed = true
      if (timer === null && queue.length === 0) farewell()
    },
    dispose() {
      for (const t of [timer, restTimer, goodbyeTimer]) {
        if (t !== null) clearTimeout(t)
      }
      timer = restTimer = goodbyeTimer = null
      queue = []
    },
  }
}
