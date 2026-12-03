"use client"

import { createContext, use } from "react"

import type { TurnScope } from "@/lib/board/turn-scope"
import type { Exchange, SessionStatus } from "@/lib/session/types"
import type { StreamAction, StreamState } from "@/lib/stream/live-exchange"

/** Server-known props handed to SeanceClient by SeanceSession. */
export interface SeanceInitial {
  spiritId: string
  spiritName: string
  status: SessionStatus
  veilThickness: number
  /** Full message for closing or closed sessions on load, else null. */
  finalMessage: string | null
  exchanges: readonly Exchange[]
}

export interface SeanceStreamValue {
  initial: SeanceInitial
  state: StreamState
  /** Lets SpiritLogShell dispatch `reconciled`. */
  dispatch: (action: StreamAction) => void
  sessionStatus: SessionStatus
  veilThickness: number
  reducedMotion: boolean
  /** True from submit until the stream ends. */
  busy: boolean
  /** In-character error for the last failed question, or null. */
  error: string | null
  /** Set when the log could not be refreshed after retries. */
  refreshNotice: string | null
  /** Scope of the current question; null before the first one. */
  turn: TurnScope | null
  ask: (question: string) => Promise<void>
}

export const SeanceStreamContext = createContext<SeanceStreamValue | null>(null)

export function useSeanceStream(): SeanceStreamValue {
  const value = use(SeanceStreamContext)
  if (!value) {
    throw new Error("useSeanceStream must be used inside SeanceClient")
  }
  return value
}
