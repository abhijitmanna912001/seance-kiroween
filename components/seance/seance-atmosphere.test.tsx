import { render } from "@testing-library/react"
import fc from "fast-check"
import { afterEach, describe, expect, it } from "vitest"
import { SeanceAtmosphere } from "@/components/seance/seance-atmosphere"
import {
  SeanceStreamContext,
  type SeanceStreamValue,
} from "@/components/seance/seance-stream-context"
import { hauntProperties } from "@/lib/atmosphere/mapping"
import { veilAtmosphere } from "@/lib/board/atmosphere"

function streamValue(veil: number): SeanceStreamValue {
  return {
    initial: {
      spiritId: "elder",
      spiritName: "Elder",
      status: "open",
      veilThickness: veil,
      finalMessage: null,
      exchanges: [],
    },
    state: { live: null, finalText: "", finalBoardAnswer: null },
    dispatch: () => {},
    sessionStatus: "open",
    veilThickness: veil,
    reducedMotion: false,
    busy: false,
    error: null,
    refreshNotice: null,
    turn: null,
    answerPhase: "none",
    goodbyeDone: false,
    markAnswerFinished: () => {},
    ask: async () => {},
  }
}

function renderAt(veil: number) {
  return render(
    <SeanceStreamContext.Provider value={streamValue(veil)}>
      <SeanceAtmosphere />
    </SeanceStreamContext.Provider>
  )
}

afterEach(() => document.body.replaceChildren())

describe("SeanceAtmosphere vignette", () => {
  it("renders exactly one vignette, at every veil value", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 0, max: 100 }),
          fc.double({ noNaN: false, noDefaultInfinity: false })
        ),
        (veil) => {
          const { container, unmount } = renderAt(veil)
          const marked = container.querySelectorAll("[data-haunt-vignette]")
          const layers = container.querySelectorAll(".vignette-layer")
          expect(marked).toHaveLength(1)
          expect(layers).toHaveLength(1)
          expect(marked[0]).toBe(layers[0])
          unmount()
        }
      ),
      { numRuns: 100 }
    )
  })

  it("is aria-hidden and ignores pointer events, at every veil value", () => {
    fc.assert(
      fc.property(fc.integer({ min: -20, max: 120 }), (veil) => {
        const { container, unmount } = renderAt(veil)
        const vignette = container.querySelector("[data-haunt-vignette]")!
        const wrapper = vignette.parentElement!
        for (const node of [vignette, wrapper]) {
          expect(node.getAttribute("aria-hidden")).toBe("true")
          expect(node.classList.contains("pointer-events-none")).toBe(true)
        }
        unmount()
      }),
      { numRuns: 100 }
    )
  })

  it("sets every --haunt-* property from the veil", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 0, max: 100 }),
          fc.double({ noNaN: false, noDefaultInfinity: false })
        ),
        (veil) => {
          const { container, unmount } = renderAt(veil)
          const vignette = container.querySelector<HTMLElement>(
            "[data-haunt-vignette]"
          )!
          const expected = hauntProperties(veil)
          for (const [name, value] of Object.entries(expected)) {
            expect(vignette.style.getPropertyValue(name), name).toBe(
              String(value)
            )
          }
          unmount()
        }
      ),
      { numRuns: 100 }
    )
  })

  it("updates the properties when the veil changes, without remounting", () => {
    const view = renderAt(100)
    const before = view.container.querySelector<HTMLElement>(
      "[data-haunt-vignette]"
    )!
    expect(before.style.getPropertyValue("--haunt-intensity")).toBe("0")
    view.rerender(
      <SeanceStreamContext.Provider value={streamValue(10)}>
        <SeanceAtmosphere />
      </SeanceStreamContext.Provider>
    )
    const after = view.container.querySelector<HTMLElement>(
      "[data-haunt-vignette]"
    )!
    expect(after).toBe(before)
    expect(
      Number(after.style.getPropertyValue("--haunt-intensity"))
    ).toBeCloseTo(0.9, 10)
  })

  it("paints above the cards (z-20) and has the fog behind them", () => {
    const { container } = renderAt(50)
    const wrapper = container.querySelector(
      "[data-haunt-vignette]"
    )!.parentElement!
    expect(wrapper.className).toMatch(/\bfixed\b/)
    expect(wrapper.className).toMatch(/\bz-20\b/)
    const fog = container.querySelector(".fog-layer")!.parentElement!
    expect(fog.className).toMatch(/-z-10\b/)
    expect(fog.querySelector(".vignette-layer")).toBeNull()
  })

  it("still drives the fog from veilAtmosphere", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (veil) => {
        const { container, unmount } = renderAt(veil)
        const fog = container.querySelector<HTMLElement>(".fog-layer")!
        expect(Number(fog.style.opacity)).toBeCloseTo(
          veilAtmosphere(veil).fog,
          10
        )
        unmount()
      }),
      { numRuns: 50 }
    )
  })
})
