export type SessionStatus = "open" | "closing" | "closed"

export interface Exchange {
  /** Assigned by the Session_Store when the exchange is recorded. */
  id: string
  question: string
  reply: string
  /** Board_Answer spelled for this exchange. Absent on legacy exchanges. */
  boardAnswer?: string
  spiritId: string
  /** Epoch ms. */
  timestamp: number
}

export interface Session {
  id: string
  spiritId: string
  /** Capped at 50, oldest discarded first. */
  exchanges: Exchange[]
  /** Monotonically increasing and uncapped. */
  exchangeCount: number
  /** 0-100, derived from exchangeCount. */
  veilThickness: number
  status: SessionStatus
  /** Set once status becomes "closing". */
  finalMessage: string | null
  /** Epoch ms. Drives the idle sweep. */
  lastActivity: number
}
