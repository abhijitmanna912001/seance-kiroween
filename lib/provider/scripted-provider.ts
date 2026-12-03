import type { SessionContext, SpiritProvider } from "@/lib/provider/types"
import type { Spirit } from "@/lib/spirits/catalog"
import { selectReply } from "@/lib/spirits/engine"

/**
 * Deterministic, offline provider. Yields each text as a single value.
 * The session's exchange count varies the reply between repeated questions.
 */
export class ScriptedSpiritProvider implements SpiritProvider {
  async *reply(
    spirit: Spirit,
    question: string,
    session: SessionContext
  ): AsyncIterable<string> {
    yield selectReply(spirit, question, session.exchangeCount).text
  }

  async *closing(spirit: Spirit): AsyncIterable<string> {
    yield spirit.finalMessage
  }
}
