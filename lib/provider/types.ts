import type { Spirit } from "@/lib/spirits/catalog"

export interface SessionContext {
  sessionId: string
  exchangeCount: number
}

export interface SpiritProvider {
  reply(
    spirit: Spirit,
    question: string,
    session: SessionContext
  ): AsyncIterable<string>

  closing(spirit: Spirit, session: SessionContext): AsyncIterable<string>
}
