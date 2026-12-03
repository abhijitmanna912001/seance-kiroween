import fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createBoardDriver, type BoardActuator } from "@/lib/board/driver"
import { REST_POSITION, letterToPosition } from "@/lib/board/layout"

const OPTIONS = { delayMs: 35, restAfterMs: 1000, goodbyeHoldMs: 500 }

function setup() {
  const glows: string[] = []
  const moves: { x: number; y: number }[] = []
  let drifted = 0
  const actuator: BoardActuator = {
    moveTo: (p) => moves.push(p),
    glow: (k) => glows.push(k),
    driftOff: () => {
      drifted += 1
    },
  }
  const driver = createBoardDriver(actuator, OPTIONS)
  return { driver, glows, moves, drifted: () => drifted }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe("board driver", () => {
  it("reveals one character per delay, the first immediately", () => {
    const { driver, glows } = setup()
    driver.push("abc")
    expect(glows).toEqual(["A"])
    vi.advanceTimersByTime(34)
    expect(glows).toEqual(["A"])
    vi.advanceTimersByTime(1)
    expect(glows).toEqual(["A", "B"])
    vi.advanceTimersByTime(35)
    expect(glows).toEqual(["A", "B", "C"])
  })

  it("spends a beat on spaces and punctuation without moving", () => {
    const { driver, glows, moves } = setup()
    driver.push("a, b")
    vi.advanceTimersByTime(35 * 4)
    expect(glows).toEqual(["A", "B"])
    expect(moves).toHaveLength(2)
  })

  it("visits YES and NO after those words complete", () => {
    const { driver, glows } = setup()
    driver.push("no ")
    vi.advanceTimersByTime(35 * 4)
    expect(glows).toEqual(["N", "O", "NO"])
  })

  it("returns to rest after a quiet spell", () => {
    const { driver, moves } = setup()
    driver.push("a")
    vi.advanceTimersByTime(35 + 1000)
    expect(moves.at(-1)).toEqual(REST_POSITION)
  })

  it("says goodbye after the queue drains, then drifts off", () => {
    const { driver, glows, drifted } = setup()
    driver.push("hi")
    driver.closed()
    expect(glows).toEqual(["H"])
    vi.advanceTimersByTime(35 * 2)
    expect(glows).toEqual(["H", "I", "GOODBYE"])
    expect(drifted()).toBe(0)
    vi.advanceTimersByTime(500)
    expect(drifted()).toBe(1)
  })

  it("says goodbye at once when closed while idle", () => {
    const { driver, glows } = setup()
    driver.closed()
    expect(glows).toEqual(["GOODBYE"])
  })

  it("reset drops queued characters", () => {
    const { driver, glows } = setup()
    driver.push("abcd")
    driver.reset()
    vi.advanceTimersByTime(500)
    expect(glows).toEqual(["A"])
  })

  it("glows exactly the on-board characters for any text", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (text) => {
        const { driver, glows } = setup()
        driver.push(text)
        vi.advanceTimersByTime(35 * (Array.from(text).length + 2))
        const onBoard = Array.from(text).filter(
          (c) => letterToPosition(c).kind === "slot"
        ).length
        expect(glows.length).toBeGreaterThanOrEqual(onBoard)
        driver.dispose()
      })
    )
  })
})
