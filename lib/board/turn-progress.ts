/**
 * Where the board answer of one question stands. Pure and keyed by the turn,
 * so a new question starts clean without any reset effect: progress stored
 * for an older turn is simply ignored.
 *
 * - `none`: no board answer accepted yet for this turn.
 * - `spelling`: an answer was accepted and the planchette has not finished.
 * - `done`: the reply sequence finished (played out, skipped) or the stream
 *   failed, so nothing is moving any more.
 */
export type AnswerPhase = "none" | "spelling" | "done"

export interface TurnProgress<Turn> {
  /** The turn this progress belongs to. */
  turn: Turn | null
  replyAnswer: AnswerPhase
  /** The GOODBYE sequence of this turn finished. */
  goodbyeDone: boolean
}

export type TurnProgressEvent =
  "board-accepted" | "reply-finished" | "goodbye-finished"

export function freshProgress<Turn>(turn: Turn | null): TurnProgress<Turn> {
  return { turn, replyAnswer: "none", goodbyeDone: false }
}

/** The progress that applies to `turn`: stored progress or a fresh one. */
export function progressFor<Turn>(
  stored: TurnProgress<Turn>,
  turn: Turn | null
): TurnProgress<Turn> {
  return stored.turn === turn ? stored : freshProgress(turn)
}

/**
 * Applies one event to the progress of `turn`. `board-accepted` only moves
 * `none` to `spelling`, so a late frame cannot reopen a finished answer.
 */
export function stepProgress<Turn>(
  stored: TurnProgress<Turn>,
  turn: Turn,
  event: TurnProgressEvent
): TurnProgress<Turn> {
  const current = progressFor(stored, turn)
  switch (event) {
    case "board-accepted":
      return current.replyAnswer === "none"
        ? { ...current, replyAnswer: "spelling" }
        : current
    case "reply-finished":
      return { ...current, replyAnswer: "done" }
    case "goodbye-finished":
      return { ...current, goodbyeDone: true }
  }
}
