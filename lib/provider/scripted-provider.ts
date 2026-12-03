import type { SpiritProvider } from "@/lib/provider/types"
import type { Spirit } from "@/lib/spirits/catalog"
import { selectReply } from "@/lib/spirits/engine"

/**
 * Deterministic, offline provider. Yields each text as a single value.
 * The session context is accepted by the interface but not needed here.
 */
export class ScriptedSpiritProvider implements SpiritProvider {
  async *reply(spirit: Spirit, question: string): AsyncIterable<string> {
    yield selectReply(spirit, question).text
  }

  async *closing(spirit: Spirit): AsyncIterable<string> {
    yield spirit.finalMessage
  }
}
