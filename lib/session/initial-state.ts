import type { SeanceInitial } from "@/components/seance/seance-stream-context"
import type { Session } from "@/lib/session/types"
import type { Spirit } from "@/lib/spirits/catalog"

/**
 * Pure mapping from a stored Session to the props SeanceClient needs. A
 * closing or closed Session reloads with the complete Final_Message, the
 * recorded Exchanges and a veil of 0, so nothing has to stream.
 */
export function buildInitialState(
  session: Session,
  spirit: Pick<Spirit, "id" | "name" | "finalMessage">
): SeanceInitial {
  const ended = session.status !== "open"
  return {
    spiritId: spirit.id,
    spiritName: spirit.name,
    status: session.status,
    veilThickness: ended ? 0 : session.veilThickness,
    finalMessage: ended ? (session.finalMessage ?? spirit.finalMessage) : null,
    exchanges: ended ? [...session.exchanges] : [],
  }
}
