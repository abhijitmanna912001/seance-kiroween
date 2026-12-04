import { render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { Board } from "@/components/seance/board"
import { QuestionForm } from "@/components/seance/question-form"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"
import { SeanceAtmosphere } from "@/components/seance/seance-atmosphere"
import {
  SeanceStreamContext,
  type SeanceStreamValue,
} from "@/components/seance/seance-stream-context"
import { hauntProperties } from "@/lib/atmosphere/mapping"
import { createTurnScope } from "@/lib/board/turn-scope"

// The page as /seance assembles it, minus the server-only session loading:
// atmosphere, board (with its Skip button) and the question form.

function value(veil: number, withTurn: boolean): SeanceStreamValue {
  return {
    initial: {
      spiritName: "Elder",
      spiritId: "elder",
      status: "open",
      veilThickness: veil,
      finalMessage: null,
      exchanges: [],
    },
    state: withTurn
      ? {
          live: {
            question: "Is anyone there?",
            spiritId: "elder",
            spiritName: "Elder",
            reply: "",
            phase: "streaming",
            exchangeId: null,
            boardAnswer: "YES",
          },
          finalText: "",
          finalBoardAnswer: null,
        }
      : { live: null, finalText: "", finalBoardAnswer: null },
    dispatch: () => {},
    sessionStatus: "open",
    veilThickness: veil,
    reducedMotion: false,
    busy: false,
    error: null,
    refreshNotice: null,
    turn: withTurn ? createTurnScope() : null,
    answerPhase: withTurn ? "spelling" : "none",
    goodbyeDone: false,
    markAnswerFinished: () => {},
    ask: async () => {},
  }
}

function page(v: SeanceStreamValue): ReactNode {
  return (
    <SeanceStreamContext.Provider value={v}>
      <SeanceAtmosphere />
      <Board />
      <QuestionForm />
    </SeanceStreamContext.Provider>
  )
}

/** The z-index utility on the element or its nearest ancestor that has one. */
function zOf(node: Element): number {
  for (let el: Element | null = node; el; el = el.parentElement) {
    const m = el.className.toString().match(/(?:^|\s)z-(\d+)(?:\s|$)/)
    if (m) return Number(m[1])
  }
  return 0
}

afterEach(() => document.body.replaceChildren())

describe("haunting wiring on the Seance_Screen", () => {
  it("renders exactly one vignette and no face-flicker wrapper", () => {
    const { container } = render(page(value(10, true)))
    expect(container.querySelectorAll("[data-haunt-vignette]")).toHaveLength(1)
    expect(container.querySelectorAll(".vignette-layer")).toHaveLength(1)
    expect(container.querySelector(".board-flicker")).toBeNull()
    // The board itself holds no vignette any more.
    expect(
      container.querySelector(
        "section[aria-label='Spirit board'] .vignette-layer"
      )
    ).toBeNull()
  })

  it("paints the Skip button, the question input and the Ask button above the vignette", () => {
    const { container } = render(page(value(10, true)))
    const vignetteZ = zOf(
      container.querySelector("[data-haunt-vignette]")!.parentElement!
    )
    expect(vignetteZ).toBe(20)
    const skip = screen.getByRole("button", { name: "Skip" })
    const input = screen.getByRole("textbox", { name: /question/i })
    const ask = screen.getByRole("button", { name: /ask/i })
    for (const control of [skip, input, ask]) {
      expect(zOf(control)).toBeGreaterThan(vignetteZ)
    }
  })

  it("leaves the vignette above the board, which sits at the default level", () => {
    const { container } = render(page(value(50, true)))
    const board = container.querySelector("section[aria-label='Spirit board']")!
    expect(zOf(board)).toBe(0)
  })

  it("keeps the vignette out of the way of pointers and assistive technology", () => {
    const { container } = render(page(value(0, true)))
    const vignette = container.querySelector("[data-haunt-vignette]")!
    expect(vignette.getAttribute("aria-hidden")).toBe("true")
    expect(vignette.classList.contains("pointer-events-none")).toBe(true)
    expect(
      vignette.parentElement!.classList.contains("pointer-events-none")
    ).toBe(true)
  })

  it("sets the --haunt-* properties on the board stage for the glow", () => {
    const { container } = render(page(value(10, false)))
    const glow = container.querySelector(".board-candle")!
    const stage = glow.parentElement!.parentElement as HTMLElement
    for (const [name, v] of Object.entries(hauntProperties(10))) {
      expect(stage.style.getPropertyValue(name), name).toBe(String(v))
    }
    expect(stage.style.getPropertyValue("--glitch")).not.toBe("")
  })

  it("follows the veil for both the vignette and the glow", () => {
    const view = render(page(value(100, false)))
    const read = (selector: string, prop: string) =>
      Number(
        view.container
          .querySelector<HTMLElement>(selector)!
          .closest<HTMLElement>("[style*='--haunt']")!
          .style.getPropertyValue(prop)
      )
    expect(read(".vignette-layer", "--haunt-vignette-opacity")).toBeCloseTo(
      0.04
    )
    expect(read(".board-candle", "--haunt-glow-amplitude")).toBeCloseTo(0.06)
    view.rerender(page(value(10, false)))
    expect(read(".vignette-layer", "--haunt-vignette-opacity")).toBeGreaterThan(
      0.19
    )
    expect(read(".board-candle", "--haunt-glow-amplitude")).toBeGreaterThan(0.2)
  })
})

describe("VeilAtmosphere static edge gradient", () => {
  const EDGE = "[class*='var(--background)_100%']"

  it("draws the static edge gradient by default (landing, error, not-found)", () => {
    const { container } = render(<VeilAtmosphere />)
    expect(container.querySelectorAll(EDGE)).toHaveLength(1)
  })

  it("leaves it out when vignette is false (the Seance_Screen)", () => {
    const { container } = render(<VeilAtmosphere vignette={false} />)
    expect(container.querySelectorAll(EDGE)).toHaveLength(0)
    // The rest of the backdrop is still drawn.
    expect(
      container.querySelectorAll("[class*='radial-gradient']").length
    ).toBe(3)
  })
})
