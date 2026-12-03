import { computeVeilThickness } from "@/lib/spirits/engine"
import type { Exchange, Session } from "@/lib/session/types"

export const MAX_EXCHANGES = 50
export const IDLE_TTL_MS = 60 * 60 * 1000
const SWEEP_INTERVAL_MS = 5 * 60 * 1000

export interface NewExchange {
  question: string
  reply: string
  boardAnswer: string
}

/**
 * In-memory Session_Store. Memory only: nothing is written to disk or a
 * database. Idle sessions are dropped lazily on access and by one unref'd
 * interval timer that is registered on the first `create()`.
 */
export class SessionStore {
  private readonly sessions = new Map<string, Session>()
  private timer: ReturnType<typeof setInterval> | null = null

  create(spiritId: string): Session {
    this.sweepIdle()
    this.ensureTimer()
    const session: Session = {
      id: crypto.randomUUID(),
      spiritId,
      exchanges: [],
      exchangeCount: 0,
      veilThickness: computeVeilThickness(0),
      status: "open",
      finalMessage: null,
      lastActivity: Date.now(),
    }
    this.sessions.set(session.id, session)
    return session
  }

  get(id: string): Session | undefined {
    const session = this.sessions.get(id)
    if (!session) return undefined
    if (this.isIdle(session, Date.now())) {
      this.sessions.delete(id)
      return undefined
    }
    return session
  }

  /**
   * Records a completed exchange. Returns the recorded Exchange, or null when
   * the session is unknown or not `open`. Marks the session `closing` when
   * veilThickness reaches 0.
   */
  recordExchange(sessionId: string, input: NewExchange): Exchange | null {
    const session = this.get(sessionId)
    if (!session || session.status !== "open") return null

    const now = Date.now()
    const exchange: Exchange = {
      id: crypto.randomUUID(),
      question: input.question,
      reply: input.reply,
      boardAnswer: input.boardAnswer,
      spiritId: session.spiritId,
      timestamp: now,
    }
    session.exchanges.push(exchange)
    if (session.exchanges.length > MAX_EXCHANGES) {
      session.exchanges.splice(0, session.exchanges.length - MAX_EXCHANGES)
    }
    session.exchangeCount += 1
    session.veilThickness = computeVeilThickness(session.exchangeCount)
    session.lastActivity = now
    if (session.veilThickness === 0) session.status = "closing"
    return exchange
  }

  /**
   * Marks an open session `closing`, optionally storing the Final_Message.
   * The Final_Message is never recorded as an Exchange. Idempotent for
   * sessions already closing or closed.
   */
  beginClosing(id: string, finalMessage?: string): Session | undefined {
    const session = this.get(id)
    if (!session) return undefined
    if (session.status === "open") session.status = "closing"
    if (finalMessage !== undefined && session.status === "closing") {
      session.finalMessage = finalMessage
    }
    session.lastActivity = Date.now()
    return session
  }

  /** Marks a `closing` session `closed`, optionally storing the Final_Message. */
  finishClosing(id: string, finalMessage?: string): Session | undefined {
    const session = this.get(id)
    if (!session || session.status === "open") return undefined
    if (finalMessage !== undefined) session.finalMessage = finalMessage
    session.status = "closed"
    session.lastActivity = Date.now()
    return session
  }

  remove(id: string): boolean {
    return this.sessions.delete(id)
  }

  /** Removes sessions idle for 60 minutes or more. Returns the count removed. */
  sweepIdle(now: number = Date.now()): number {
    let removed = 0
    for (const [id, session] of this.sessions) {
      if (this.isIdle(session, now)) {
        this.sessions.delete(id)
        removed += 1
      }
    }
    return removed
  }

  private isIdle(session: Session, now: number): boolean {
    return now - session.lastActivity >= IDLE_TTL_MS
  }

  private ensureTimer(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.sweepIdle(), SWEEP_INTERVAL_MS)
    this.timer.unref()
  }
}

const globalForSessions = globalThis as unknown as {
  __seanceSessionStore?: SessionStore
}

/**
 * Process-wide singleton, always attached to globalThis (in production too).
 * Route handlers and Server Components may be bundled separately, so a
 * module-level instance could be duplicated. Sharing one instance also keeps
 * the sweep timer registered once (`ensureTimer` is lazy per instance).
 */
export const sessionStore = (globalForSessions.__seanceSessionStore ??=
  new SessionStore())
