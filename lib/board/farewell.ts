import type { SessionStatus } from "@/lib/session/types"

/**
 * The one plain line shown when the séance is over. It replaces the spirit's
 * farewell paragraph and is deliberately not in the spirit's voice.
 */
export const FAREWELL_TEXT = "The séance has ended."

interface FarewellInput {
  /** Live status, including the client's override while a stream runs. */
  sessionStatus: SessionStatus
  /** Status when the page loaded. */
  initialStatus: SessionStatus
  /** The GOODBYE sequence of this turn has finished (played out or skipped). */
  goodbyeDone: boolean
}

/**
 * True once the farewell line may show. An ended session that was loaded
 * (a reload) shows it at once. A session that closes live shows it only after
 * the planchette has finished spelling GOODBYE.
 */
export function farewellVisible({
  sessionStatus,
  initialStatus,
  goodbyeDone,
}: FarewellInput): boolean {
  if (sessionStatus === "open") return false
  return initialStatus !== "open" || goodbyeDone
}
