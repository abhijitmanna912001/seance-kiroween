import { cookies } from "next/headers"

import { selectBoardAnswer } from "@/lib/board/answer"
import { spiritProvider } from "@/lib/provider"
import { SESSION_COOKIE_NAME } from "@/lib/session/cookie"
import { sessionStore } from "@/lib/session/store"
import { getSpirit } from "@/lib/spirits/cached-catalog"
import { chunkText } from "@/lib/stream/chunker"
import { encodeFrame } from "@/lib/stream/frames"
import { pause } from "@/lib/stream/pacing"

const MAX_QUESTION_LENGTH = 280

function errorResponse(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

/** iteratorToStream pattern from the Route Handler docs, with cancellation. */
function iteratorToStream(
  iterator: AsyncGenerator<Uint8Array, void, undefined>
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await iterator.next()
      if (done) {
        controller.close()
      } else {
        controller.enqueue(value)
      }
    },
    async cancel() {
      await iterator.return()
    },
  })
}

export async function POST(request: Request): Promise<Response> {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const session = sessionId ? sessionStore.get(sessionId) : undefined
  if (!sessionId || !session) {
    return errorResponse(401, "Unknown session")
  }
  if (session.status !== "open") {
    return errorResponse(409, "Session is closing or closed")
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, "Invalid JSON body")
  }
  const rawQuestion =
    typeof body === "object" && body !== null
      ? (body as { question?: unknown }).question
      : undefined
  if (typeof rawQuestion !== "string") {
    return errorResponse(400, "question is required")
  }
  const question = rawQuestion.trim()
  if (question.length === 0) {
    return errorResponse(400, "question must not be empty")
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    return errorResponse(400, "question is too long")
  }

  const spirit = await getSpirit(session.spiritId)
  if (!spirit) {
    return errorResponse(500, "Spirit not found")
  }

  // The session may have changed while awaiting; re-check before any provider call.
  const current = sessionStore.get(sessionId)
  if (!current || current.status !== "open") {
    return errorResponse(409, "Session is closing or closed")
  }

  const signal = request.signal

  const previousBoardAnswer = current.exchanges.at(-1)?.boardAnswer ?? null
  const boardAnswer = selectBoardAnswer({
    spiritId: current.spiritId,
    question,
    exchangeCount: current.exchangeCount,
    sessionStatus: current.status,
    previousBoardAnswer,
    isClosingExchange: false,
  })

  async function* run(): AsyncGenerator<Uint8Array, void, undefined> {
    yield encodeFrame({ type: "board", answer: boardAnswer })
    let reply = ""
    let revealed = false
    for await (const piece of spiritProvider.reply(spirit!, question, {
      sessionId: sessionId!,
      exchangeCount: current!.exchangeCount,
    })) {
      if (signal.aborted) throw new Error("Request aborted")
      reply += piece
      for (const chunk of chunkText(piece)) {
        if (revealed) {
          await pause(signal)
          if (signal.aborted) throw new Error("Request aborted")
        }
        revealed = true
        yield encodeFrame({ type: "chunk", segment: "reply", chunk })
      }
    }

    // No await between the abort check and recording.
    if (signal.aborted) throw new Error("Request aborted")
    const exchange = sessionStore.recordExchange(sessionId!, {
      question,
      reply,
      boardAnswer,
    })
    if (!exchange) throw new Error("Session is no longer open")

    const after = sessionStore.get(sessionId!)
    const closing = after?.status === "closing"
    yield encodeFrame({
      type: "done",
      segment: "reply",
      exchangeId: exchange.id,
      veilThickness: after?.veilThickness ?? 0,
      closing,
    })
    if (!after || !closing) return

    sessionStore.beginClosing(sessionId!)
    let finalMessage = ""
    let completed = false
    let finalRevealed = false
    try {
      // Emitted once even if the final segment yields no chunks. Inside the
      // try so a cancel at this yield still runs finishClosing.
      yield encodeFrame({
        type: "board",
        answer: selectBoardAnswer({
          spiritId: after.spiritId,
          question,
          exchangeCount: after.exchangeCount,
          sessionStatus: after.status,
          previousBoardAnswer: boardAnswer,
          isClosingExchange: true,
        }),
      })
      for await (const piece of spiritProvider.closing(spirit!, {
        sessionId: sessionId!,
        exchangeCount: after.exchangeCount,
      })) {
        if (signal.aborted) throw new Error("Request aborted")
        finalMessage += piece
        for (const chunk of chunkText(piece)) {
          if (finalRevealed) {
            await pause(signal)
            if (signal.aborted) throw new Error("Request aborted")
          }
          finalRevealed = true
          yield encodeFrame({ type: "chunk", segment: "final", chunk })
        }
      }
      completed = true
    } finally {
      // Success, failure, abort or cancel: the Exchange stays, Session closes.
      sessionStore.finishClosing(
        sessionId!,
        completed ? finalMessage : undefined
      )
    }
  }

  return new Response(iteratorToStream(run()), {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}
