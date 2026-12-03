import { cookies } from "next/headers"

import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_OPTIONS,
} from "@/lib/session/cookie"
import { sessionStore } from "@/lib/session/store"
import { getSpirit } from "@/lib/spirits/cached-catalog"

function errorResponse(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, "Invalid JSON body")
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return errorResponse(400, "Invalid request body")
  }

  const cookieStore = await cookies()
  const incomingId = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const payload = body as { action?: unknown; spiritId?: unknown }

  if (payload.action === "new") {
    const session = incomingId ? sessionStore.get(incomingId) : undefined
    if (!incomingId || !session) {
      return errorResponse(401, "Unknown session")
    }
    if (session.status === "open") {
      return errorResponse(409, "Session is still open")
    }
    sessionStore.remove(incomingId)
    cookieStore.delete(SESSION_COOKIE_NAME)
    return Response.json({ ok: true })
  }

  if (typeof payload.spiritId !== "string") {
    return errorResponse(400, "spiritId is required")
  }

  const spirit = await getSpirit(payload.spiritId)
  if (!spirit) {
    return errorResponse(400, "Unknown spirit")
  }

  if (incomingId) sessionStore.remove(incomingId)

  const session = sessionStore.create(spirit.id)
  cookieStore.set(SESSION_COOKIE_NAME, session.id, SESSION_COOKIE_OPTIONS)
  return Response.json({ ok: true })
}
