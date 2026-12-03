export interface LiveExchange {
  question: string
  spiritId: string
  spiritName: string
  reply: string
  phase: "streaming" | "reconciling"
  /** Set by the done frame. */
  exchangeId: string | null
}

export interface StreamState {
  live: LiveExchange | null
  /** Final_Message text; never part of an Exchange. */
  finalText: string
}

export type StreamAction =
  | { type: "open"; question: string; spiritId: string; spiritName: string }
  | { type: "reply-chunk"; chunk: string }
  | { type: "final-chunk"; chunk: string }
  | { type: "done"; exchangeId: string }
  /** Error, abort, or stream ended without done. */
  | { type: "fail" }
  | { type: "reconciled"; recordedIds: readonly string[] }

export const initialStreamState: StreamState = { live: null, finalText: "" }

export function streamReducer(
  state: StreamState,
  action: StreamAction
): StreamState {
  switch (action.type) {
    case "open":
      return {
        ...state,
        live: {
          question: action.question,
          spiritId: action.spiritId,
          spiritName: action.spiritName,
          reply: "",
          phase: "streaming",
          exchangeId: null,
        },
      }
    case "reply-chunk":
      if (!state.live || state.live.phase !== "streaming") return state
      return {
        ...state,
        live: { ...state.live, reply: state.live.reply + action.chunk },
      }
    case "final-chunk":
      return { ...state, finalText: state.finalText + action.chunk }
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
