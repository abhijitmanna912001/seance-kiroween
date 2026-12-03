// Feature: ouija-board-behavior, Property 17: Board_Answer computation is provider-independent
// **Validates: Requirements 12.2, 12.3**
import fc from "fast-check"
import { afterEach, describe, expect, it, vi } from "vitest"

const cookieState = vi.hoisted(() => ({ sessionId: "" as string }))

// The active provider is swappable per run; the route sees a delegating object.
const providerState = vi.hoisted(() => ({
  active: undefined as
    undefined | import("@/lib/provider/types").SpiritProvider,
}))

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "seance_session" ? { value: cookieState.sessionId } : undefined,
  }),
}))

vi.mock("@/lib/spirits/cached-catalog", async () => {
  const { SPIRITS } = await import("@/lib/spirits/catalog")
  return {
    getSpirit: async (id: string) => SPIRITS.find((s) => s.id === id),
    getSpirits: async () => SPIRITS,
  }
})

vi.mock("@/lib/stream/pacing", () => ({
  REVEAL_DELAY_MS: 0,
  pause: () => Promise.resolve(),
}))

vi.mock("@/lib/provider", () => ({
  spiritProvider: {
    reply: (...args: Parameters<SpiritProviderReply>) =>
      providerState.active!.reply(...args),
    closing: (...args: Parameters<SpiritProviderClosing>) =>
      providerState.active!.closing(...args),
  },
}))

import { POST } from "@/app/api/ask/route"
import { selectBoardAnswer } from "@/lib/board/answer"
import { ScriptedSpiritProvider } from "@/lib/provider/scripted-provider"
import type { SpiritProvider } from "@/lib/provider/types"
import { sessionStore } from "@/lib/session/store"
import { SPIRITS } from "@/lib/spirits/catalog"
import { decodeFrames, type StreamFrame } from "@/lib/stream/frames"

type SpiritProviderReply = SpiritProvider["reply"]
type SpiritProviderClosing = SpiritProvider["closing"]

const spiritId = fc.constantFrom(...SPIRITS.map((s) => s.id))

const question = fc
  .oneof(
    fc.constantFrom(
      "Will I be happy?",
      "Is anyone here?",
      "Can't you stay?",
      "Is it dangerous?",
      "Who are you?"
    ),
    fc.string({ minLength: 1, maxLength: 280 })
  )
  .map((q) => (q.trim().length === 0 ? "Who are you?" : q))
  .filter((q) => q.trim().length <= 280)

const previousAnswer = fc.constantFrom("YES", "NO", "BEWARE", "CELLAR", "SOON")

// 9 makes this exchange the one that brings the veil to 0 (closing).
const priorCount = fc.integer({ min: 0, max: 9 })

// Pieces that look like board words, are empty, or are arbitrary text.
const piece = fc.oneof(
  fc.constantFrom("YES", "NO", "GOODBYE", "", "no", "yes ", "GOODBYE."),
  fc.string({ maxLength: 40 })
)
const pieces = fc.array(piece, { minLength: 0, maxLength: 5 })

function stubProvider(
  replyPieces: string[],
  closingPieces: string[]
): SpiritProvider {
  async function* from(list: string[]) {
    for (const p of list) yield p
  }
  return {
    reply: () => from(replyPieces),
    closing: () => from(closingPieces),
  }
}

interface Outcome {
  boards: string[]
  stored: (string | undefined)[]
}

async function run(
  provider: SpiritProvider,
  id: string,
  q: string,
  count: number,
  previous: string
): Promise<Outcome> {
  providerState.active = provider
  const session = sessionStore.create(id)
  cookieState.sessionId = session.id
  for (let i = 0; i < count; i++) {
    sessionStore.recordExchange(session.id, {
      question: `earlier ${i}`,
      reply: "earlier",
      boardAnswer: i === count - 1 ? previous : "BEWARE",
    })
  }
  const response = await POST(
    new Request("http://localhost/api/ask", {
      method: "POST",
      body: JSON.stringify({ question: q }),
    })
  )
  expect(response.status).toBe(200)
  const { frames, rest } = decodeFrames(await response.text())
  expect(rest).toBe("")
  const boards = frames
    .filter((f): f is Extract<StreamFrame, { type: "board" }> => {
      return f.type === "board"
    })
    .map((f) => f.answer)
  const stored = (sessionStore.get(session.id)?.exchanges ?? []).map(
    (e) => e.boardAnswer
  )
  return { boards, stored }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("ask route provider independence", () => {
  it("computes the same Board_Answer for any provider and environment", async () => {
    await fc.assert(
      fc.asyncProperty(
        spiritId,
        question,
        priorCount,
        previousAnswer,
        pieces,
        pieces,
        async (id, q, count, previous, replyPieces, closingPieces) => {
          const closes = count === 9
          const expectedFirst = selectBoardAnswer({
            spiritId: id,
            question: q.trim(),
            exchangeCount: count,
            sessionStatus: "open",
            previousBoardAnswer: count > 0 ? previous : null,
            isClosingExchange: false,
          })

          const scripted = await run(
            new ScriptedSpiritProvider(),
            id,
            q,
            count,
            previous
          )
          const stub = await run(
            stubProvider(replyPieces, closingPieces),
            id,
            q,
            count,
            previous
          )

          vi.stubEnv("SEANCE_PROVIDER", "llm")
          vi.stubEnv("OPENAI_API_KEY", "not-a-real-key")
          vi.stubEnv("ANTHROPIC_API_KEY", "not-a-real-key")
          const withEnv = await run(
            new ScriptedSpiritProvider(),
            id,
            q,
            count,
            previous
          )
          vi.unstubAllEnvs()

          expect(stub).toEqual(scripted)
          expect(withEnv).toEqual(scripted)

          expect(scripted.boards[0]).toBe(expectedFirst)
          expect(scripted.boards).toHaveLength(closes ? 2 : 1)
          if (closes) expect(scripted.boards[1]).toBe("GOODBYE")
          expect(scripted.stored.at(-1)).toBe(expectedFirst)
        }
      ),
      { numRuns: 25 }
    )
  })
})
