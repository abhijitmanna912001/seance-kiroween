// Feature: ouija-board-behavior, Property 16: The "board spelled" label renders for exactly the Exchanges that have one
// **Validates: Requirements 11.3, 11.4, 11.5**
import * as fc from "fast-check"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ExchangeCard } from "@/components/seance/exchange-card"
import { SpiritLogList } from "@/components/seance/spirit-log-list"
import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import type { Exchange } from "@/lib/session/types"

const NUM_RUNS = 25

// Free text that never contains the label prefix, so label counting is exact.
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
      reply: plainText,
      answer: fc.oneof(answerArb, legacyArb),
    })
    .map(({ question, reply, answer }) => ({
      answer,
      exchange: {
        id: `ex-${id}`,
        question,
        reply,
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

function labels(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll("p"))
    .map((p) => p.textContent ?? "")
    .filter((t) => t.startsWith(BOARD_SPELLED_PREFIX))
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
  const base = { question: c.question, reply: c.reply, spiritName: "Spirit" }
  const props =
    override && "omit" in override
      ? base
      : { ...base, boardAnswer: override ? override.value : c.boardAnswer }
  return renderToStaticMarkup(createElement(ExchangeCard, props))
}

describe("Property 16: board spelled label", () => {
  it("SpiritLogList renders the label for exactly the exchanges with a non-empty boardAnswer", () => {
    fc.assert(
      fc.property(casesArb, (cases) => {
        const root = parse(renderList(cases.map((c) => c.exchange)))
        const items = Array.from(root.querySelectorAll("li"))
        expect(items).toHaveLength(cases.length)

        // The list renders newest first.
        const ordered = [...cases].reverse()
        ordered.forEach((c, i) => {
          const found = labels(items[i])
          if (hasAnswer(c.answer)) {
            // textContent comparison proves HTML escaping round-trips.
            expect(found).toEqual([`${BOARD_SPELLED_PREFIX}${c.answer}`])
          } else {
            expect(found).toEqual([])
          }
        })

        const expected = cases.filter((c) => hasAnswer(c.answer)).length
        expect(labels(root)).toHaveLength(expected)
      }),
      { numRuns: NUM_RUNS }
    )
  })

  it("ExchangeCard renders the label once, escaped, only for a non-empty boardAnswer", () => {
    fc.assert(
      fc.property(caseArb(0), (c) => {
        const html = renderCard(c.exchange)
        const found = labels(parse(html))
        if (hasAnswer(c.answer)) {
          expect(found).toEqual([`${BOARD_SPELLED_PREFIX}${c.answer}`])
          // No raw markup from the answer leaks into the HTML.
          expect(parse(html).querySelector("b")).toBeNull()
        } else {
          expect(found).toEqual([])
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
