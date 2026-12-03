export interface LiveExchange {
  question: string
  spiritId: string
  spiritName: string
  reply: string
  phase: "streaming" | "reconciling"
  /** Set by the done frame. */
  exchangeId: string | null
  /** Board_Answer from the board frame; null until one is accepted. */
  boardAnswer: string | null
}

export interface StreamState {
  live: LiveExchange | null
  /** Final_Message text; never part of an Exchange. */
  finalText: string
  /** Board_Answer for the Final_Message; only ever GOODBYE. */
  finalBoardAnswer: string | null
}

export type StreamAction =
  | { type: "open"; question: string; spiritId: string; spiritName: string }
  | { type: "board"; answer: string }
  | { type: "reply-chunk"; chunk: string }
  | { type: "final-chunk"; chunk: string }
  | { type: "final-board"; answer: string }
  | { type: "done"; exchangeId: string }
  /** Error, abort, or stream ended without done. */
  | { type: "fail" }
  | { type: "reconciled"; recordedIds: readonly string[] }

export const initialStreamState: StreamState = {
  live: null,
  finalText: "",
  finalBoardAnswer: null,
}

export function streamReducer(
  state: StreamState,
  action: StreamAction
): StreamState {
  switch (action.type) {
    case "open":
      return {
        ...state,
        finalBoardAnswer: null,
        live: {
          question: action.question,
          spiritId: action.spiritId,
          spiritName: action.spiritName,
          reply: "",
          phase: "streaming",
          exchangeId: null,
          boardAnswer: null,
        },
      }
    case "board":
      if (!state.live || state.live.phase !== "streaming") return state
      if (state.live.reply !== "" || state.live.boardAnswer !== null) {
        return state
      }
      return { ...state, live: { ...state.live, boardAnswer: action.answer } }
    case "reply-chunk":
      if (!state.live || state.live.phase !== "streaming") return state
      return {
        ...state,
        live: { ...state.live, reply: state.live.reply + action.chunk },
      }
    case "final-chunk":
      return { ...state, finalText: state.finalText + action.chunk }
    case "final-board":
      if (
        state.finalText !== "" ||
        state.finalBoardAnswer !== null ||
        action.answer !== "GOODBYE"
      ) {
        return state
      }
      return { ...state, finalBoardAnswer: action.answer }
    case "done":
      if (!state.live || state.live.phase !== "streaming") return state
      return {
        ...state,
        live: {
          ...state.live,
          phase: "reconciling",
          exchangeId: action.exchangeId,
        },
      }
    case "fail":
      if (!state.live || state.live.phase !== "streaming") return state
      return { ...state, live: null }
    case "reconciled":
      if (
        !state.live ||
        state.live.exchangeId === null ||
        !action.recordedIds.includes(state.live.exchangeId)
      ) {
        return state
      }
      return { ...state, live: null }
  }
}

/** Returns null once the live row's exchange id is in recordedIds. */
export function visibleLiveExchange(
  state: StreamState,
  recordedIds: readonly string[]
): LiveExchange | null {
  const { live } = state
  if (!live) return null
  if (live.exchangeId !== null && recordedIds.includes(live.exchangeId)) {
    return null
  }
  return live
}
