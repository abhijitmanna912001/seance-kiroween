// Feature: spirit-voices, Group 2: the log entry and the pending word
// **Validates: Requirements 7.1, 7.4, 7.6, 8.3, 17.3**
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { ExchangeCard } from "@/components/seance/exchange-card"
import { SpiritLogShell } from "@/components/seance/spirit-log-shell"
import {
  SeanceStreamContext,
  type SeanceStreamValue,
} from "@/components/seance/seance-stream-context"
import type { AnswerPhase } from "@/lib/board/turn-progress"
import {
  initialStreamState,
  type StreamState,
} from "@/lib/stream/live-exchange"

afterEach(() => document.body.replaceChildren())

describe("ExchangeCard", () => {
  it("shows the question, the spirit name and the word, and nothing else", () => {
    const { container } = render(
      <ExchangeCard
        question="How will you kill me?"
        spiritName="Morwenna Ashgrove"
        boardAnswer="HELD UNDER"
        latest="recorded"
      />
    )
    const text = container.textContent ?? ""
    expect(text).toContain("You asked")
    expect(text).toContain("How will you kill me?")
    expect(text).toContain("Morwenna Ashgrove")
    expect(text).toContain("HELD UNDER")
    // Question block, then the spirit block. No third text block.
    const word = container.querySelector("[data-board-word]")
    expect(word).not.toBeNull()
    expect(container.querySelectorAll("p")).toHaveLength(2)
  })

  it("makes the word larger than the question and the spirit name", () => {
    const { container } = render(
      <ExchangeCard question="q" spiritName="Spirit" boardAnswer="NEVER" />
    )
    const word = container.querySelector("[data-board-word]")!
    expect(word.className).toContain("text-3xl")
    expect(word.className).toContain("font-heading")
    expect(word.className).toContain("uppercase")
    expect(word.className).toMatch(/tracking-\[0\.3em\]/)
    // The question paragraph and the spirit name are small text.
    const question = container.querySelector("p:not([data-board-word])")!
    expect(question.className).toContain("text-sm")
    expect(question.className).not.toContain("text-3xl")
  })

  it("hides the hidden prefix from sight and keeps it for screen readers", () => {
    const { container } = render(
      <ExchangeCard question="q" spiritName="S" boardAnswer="NEVER" />
    )
    const prefix = container.querySelector("[data-board-word] .sr-only")!
    expect(prefix.textContent).toBe("The board spelled: ")
    const visible = container.cloneNode(true) as HTMLElement
    visible.querySelectorAll(".sr-only").forEach((el) => el.remove())
    expect(visible.textContent).not.toContain("The board spelled")
  })

  it("gives only the newest word the red ember border", () => {
    const word = (latest?: "live" | "recorded") =>
      render(
        <ExchangeCard
          question="q"
          spiritName="S"
          boardAnswer="NEVER"
          latest={latest}
        />
      ).container.querySelector("[data-board-word]")!.className
    expect(word("live")).toContain("border-ember")
    const recorded = word("recorded")
    expect(recorded).toContain("border-ember")
    // A live row is newer, so the stored entry hands the accent over to it.
    expect(recorded).toContain("group-data-[live=true]/log:border-border")
    const older = word(undefined)
    expect(older).toContain("border-border")
    expect(older).not.toContain("border-ember")
  })

  it("gives the card in progress a faint ember border, not the violet primary", () => {
    const { container } = render(
      <ExchangeCard question="q" spiritName="S" inProgress />
    )
    const card = container.querySelector("article")!.className
    expect(card).toContain("border-ember/60")
    expect(card).not.toContain("border-primary")
  })

  it("renders a legacy exchange without a word and without error", () => {
    const { container } = render(
      <ExchangeCard question="old" spiritName="S" boardAnswer={undefined} />
    )
    expect(container.querySelector("[data-board-word]")).toBeNull()
    expect(container.textContent).toContain("old")
  })
})

function value(
  state: StreamState,
  answerPhase: AnswerPhase
): SeanceStreamValue {
  return {
    initial: {
      spiritId: "elder",
      spiritName: "Elder",
      status: "open",
      veilThickness: 90,
      finalMessage: null,
      exchanges: [],
    },
    state,
    dispatch: () => {},
    sessionStatus: "open",
    veilThickness: 90,
    reducedMotion: false,
    busy: false,
    error: null,
    refreshNotice: null,
    turn: null,
    answerPhase,
    goodbyeDone: false,
    markAnswerFinished: () => {},
    ask: async () => {},
  }
}

function shell(
  state: StreamState,
  answerPhase: AnswerPhase,
  children: ReactNode
) {
  return (
    <SeanceStreamContext.Provider value={value(state, answerPhase)}>
      <SpiritLogShell recordedIds={["old-1"]} recordedCount={1}>
        {children}
      </SpiritLogShell>
    </SeanceStreamContext.Provider>
  )
}

const liveState: StreamState = {
  ...initialStreamState,
  live: {
    question: "now",
    spiritId: "elder",
    spiritName: "Elder",
    reply: "",
    phase: "streaming",
    exchangeId: null,
    boardAnswer: "DROWNING",
  },
}

describe("SpiritLogShell pending word", () => {
  it("marks the log pending only while the answer is being spelled", () => {
    for (const [phase, pending] of [
      ["none", "false"],
      ["spelling", "true"],
      ["done", "false"],
    ] as const) {
      const { container, unmount } = render(shell(liveState, phase, null))
      const wrapper = container.querySelector(".group\\/log")!
      expect(wrapper.getAttribute("data-pending")).toBe(pending)
      expect(wrapper.getAttribute("data-live")).toBe("true")
      unmount()
    }
  })

  it("reports no live row when the stream state has none", () => {
    const { container } = render(shell(initialStreamState, "spelling", null))
    const wrapper = container.querySelector(".group\\/log")!
    expect(wrapper.getAttribute("data-live")).toBe("false")
    expect(wrapper.getAttribute("data-pending")).toBe("true")
  })

  it("the live word and the newest stored word carry the hiding variants, older words do not", () => {
    const { container } = render(
      shell(
        liveState,
        "spelling",
        <>
          <ExchangeCard
            question="a"
            spiritName="S"
            boardAnswer="HUSH"
            latest="recorded"
          />
          <ExchangeCard question="b" spiritName="S" boardAnswer="SALT" />
        </>
      )
    )
    const byWord = (text: string) =>
      Array.from(
        container.querySelectorAll<HTMLElement>("[data-board-word]")
      ).find((el) => el.textContent?.includes(text))!
    expect(byWord("DROWNING").className).toContain(
      "group-data-[pending=true]/log:invisible"
    )
    const recorded = byWord("HUSH").className
    expect(recorded).toContain("group-data-[pending=true]/log:")
    expect(recorded).toContain("group-data-[live=false]/log:")
    expect(recorded).toContain("invisible")
    expect(byWord("SALT").className).not.toContain("invisible")
  })
})
