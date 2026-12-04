// Feature: spirit-voices (was ouija-board-behavior Property 16): the Spirit Log
// shows the question, the spirit and one board word, and nothing else.
// **Validates: Requirements 7.1, 7.2, 7.3, 7.5, 8.3, 8.5 (spirit-voices)**
import * as fc from "fast-check"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ExchangeCard } from "@/components/seance/exchange-card"
import { SpiritLogList } from "@/components/seance/spirit-log-list"
import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import type { Exchange } from "@/lib/session/types"

const NUM_RUNS = 25
const PARAGRAPH_MARK = "PARAGRAPH-MARK-"

// Free text that never contains the label prefix, so counting is exact.
const plainText = fc
  .string({ maxLength: 40 })
  .filter((s) => !s.includes(BOARD_SPELLED_PREFIX))

// Non-empty answers biased towards characters that need HTML escaping.
const answerArb = fc
  .array(
    fc.oneof(
      fc.constantFrom("<", ">", "&", '"', "'", "&amp;", "<b>x</b>", " "),
      fc.string({ maxLength: 6 })
    ),
    { minLength: 1, maxLength: 8 }
  )
  .map((parts) => parts.join(""))
  .filter((s) => s !== "")

const legacyArb = fc.constantFrom<undefined | null | "">(undefined, null, "")

type Case = { exchange: Exchange; answer: string | null | undefined }

const caseArb = (id: number): fc.Arbitrary<Case> =>
  fc
    .record({
      question: plainText,
      answer: fc.oneof(answerArb, legacyArb),
    })
    .map(({ question, answer }) => ({
      answer,
      exchange: {
        id: `ex-${id}`,
        question,
        // The stored paragraph must never reach the markup.
        reply: `${PARAGRAPH_MARK}${id}`,
        spiritId: "spirit",
        timestamp: id,
        // Legacy shapes (null, "") are tolerated at runtime by the component.
        boardAnswer: answer as string | undefined,
      },
    }))

const casesArb = fc
  .integer({ min: 0, max: 8 })
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => caseArb(i))))

const hasAnswer = (a: unknown): a is string => typeof a === "string" && a !== ""

function parse(html: string): HTMLElement {
  const root = document.createElement("div")
  root.innerHTML = html
  return root
}

function words(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[data-board-word]"))
}

/** Text a sighted user can see: everything except sr-only elements. */
function visibleText(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement
  clone.querySelectorAll(".sr-only").forEach((el) => el.remove())
  return clone.textContent ?? ""
}

function renderList(exchanges: Exchange[]): string {
  return renderToStaticMarkup(
    createElement(SpiritLogList, { exchanges, spiritName: "Spirit" })
  )
}

function renderCard(
  c: Exchange,
  override?: { omit: true } | { value: string | null | undefined }
): string {
  const base = { question: c.question, spiritName: "Spirit" }
  const props =
    override && "omit" in override
      ? base
      : { ...base, boardAnswer: override ? override.value : c.boardAnswer }
  return renderToStaticMarkup(createElement(ExchangeCard, props))
}

describe("board word in the Spirit Log", () => {
  it("SpiritLogList shows the word for exactly the exchanges with a non-empty boardAnswer, and never the paragraph", () => {
    fc.assert(
      fc.property(casesArb, (cases) => {
        const html = renderList(cases.map((c) => c.exchange))
        expect(html).not.toContain(PARAGRAPH_MARK)
        const root = parse(html)
        const items = Array.from(root.querySelectorAll("li"))
        expect(items).toHaveLength(cases.length)

        // The list renders newest first.
        const ordered = [...cases].reverse()
        ordered.forEach((c, i) => {
          const found = words(items[i])
          if (hasAnswer(c.answer)) {
            expect(found).toHaveLength(1)
            // textContent comparison proves HTML escaping round-trips.
            expect(found[0].textContent).toBe(
              `${BOARD_SPELLED_PREFIX}${c.answer}`
            )
          } else {
            expect(found).toHaveLength(0)
          }
        })

        const expected = cases.filter((c) => hasAnswer(c.answer)).length
        expect(words(root)).toHaveLength(expected)
      }),
      { numRuns: NUM_RUNS }
    )
  })

  it("only the newest stored entry is marked latest", () => {
    fc.assert(
      fc.property(casesArb, (cases) => {
        const root = parse(renderList(cases.map((c) => c.exchange)))
        const items = Array.from(root.querySelectorAll("li"))
        const ordered = [...cases].reverse()
        ordered.forEach((c, i) => {
          if (!hasAnswer(c.answer)) return
          const marker = words(items[i])[0].getAttribute("data-latest")
          expect(marker).toBe(i === 0 ? "recorded" : null)
        })
      }),
      { numRuns: NUM_RUNS }
    )
  })

  it("names the word for assistive technology and shows no visible label", () => {
    fc.assert(
      fc.property(caseArb(0), (c) => {
        const html = renderCard(c.exchange)
        const root = parse(html)
        expect(root.querySelector("b")).toBeNull()
        expect(visibleText(root)).not.toContain("The board spelled")
        if (hasAnswer(c.answer)) {
          const [word] = words(root)
          const prefix = word.querySelector("span.sr-only")
          expect(prefix?.textContent).toBe(BOARD_SPELLED_PREFIX)
          // The word is one text node after the hidden prefix: letter spacing
          // is CSS only, so it is read as a word, not letter by letter.
          expect(word.childNodes).toHaveLength(2)
          expect(word.lastChild?.textContent).toBe(c.answer)
          expect(word.className).toContain("tracking-")
        } else {
          expect(words(root)).toHaveLength(0)
        }
      }),
      { numRuns: NUM_RUNS }
    )
  })

  it("legacy exchanges render markup identical to omitting the prop", () => {
    fc.assert(
      fc.property(caseArb(0), legacyArb, (c, legacy) => {
        const omitted = renderCard(c.exchange, { omit: true })
        expect(renderCard(c.exchange, { value: legacy })).toBe(omitted)

        // Same through SpiritLogList for a legacy exchange.
        const { boardAnswer, ...rest } = c.exchange
        void boardAnswer
        const viaList = renderList([{ ...rest, boardAnswer: legacy as never }])
        const viaListOmitted = renderList([rest])
        expect(viaList).toBe(viaListOmitted)
      }),
      { numRuns: NUM_RUNS }
    )
  })
})
