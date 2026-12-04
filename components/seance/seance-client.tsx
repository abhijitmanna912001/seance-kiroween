"use client"

import { useRouter } from "next/navigation"
import {
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react"

import {
  SeanceStreamContext,
  type SeanceInitial,
} from "@/components/seance/seance-stream-context"
import { isValidBoardAnswer } from "@/lib/board/answer"
import { createTurnScope, type TurnScope } from "@/lib/board/turn-scope"
import {
  freshProgress,
  progressFor,
  stepProgress,
  type TurnProgress,
  type TurnProgressEvent,
} from "@/lib/board/turn-progress"
import type { SessionStatus } from "@/lib/session/types"
import { decodeFrames, type StreamFrame } from "@/lib/stream/frames"
import { initialStreamState, streamReducer } from "@/lib/stream/live-exchange"

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"
const MAX_REFRESH_ATTEMPTS = 3
const REFRESH_RETRY_DELAY_MS = 250
const REFRESH_NOTICE = "The log could not be refreshed"
const GENERIC_ERROR = "The spirit's voice faded. Ask again."

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

function getReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

function getServerReducedMotion() {
  return false
}

function errorForStatus(status: number): string {
  if (status === 409) return "The veil has closed. The spirit speaks no more."
  if (status === 400) return "The spirit could not hear that question."
  return GENERIC_ERROR
}

interface SeanceClientProps {
  initial: SeanceInitial
  /** Suspense-wrapped Spirit_Log and the other server-rendered parts. */
  children: ReactNode
}

export function SeanceClient({ initial, children }: SeanceClientProps) {
  const router = useRouter()
  const [state, dispatch] = useReducer(streamReducer, initialStreamState)
  const [isPending, startTransition] = useTransition()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusOverride, setStatusOverride] = useState<SessionStatus | null>(
    null
  )
  const [veilOverride, setVeilOverride] = useState<number | null>(null)
  const [reconcile, setReconcile] = useState<{ attempts: number } | null>(null)
  // The scope of the current question, created in ask() (never during render).
  // null until the first question; consumers treat null as "no turn yet".
  const [turn, setTurn] = useState<TurnScope | null>(null)
  // Where this turn's board answer stands. Keyed by the scope object, so a new
  // question starts clean without a reset effect (see lib/board/turn-progress).
  const [storedProgress, setStoredProgress] = useState<TurnProgress<TurnScope>>(
    () => freshProgress<TurnScope>(null)
  )
  const progress = progressFor(storedProgress, turn)
  const busyRef = useRef(false)
  // The scope of the newest ask, so a late finally of an older one is inert.
  const activeScopeRef = useRef<TurnScope | null>(null)

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion
  )

  // Hiding the route under <Activity> runs this cleanup without unmounting,
  // so cancel is tied to the effect, and also to pagehide. Each run cancels
  // the scope it was created for.
  useEffect(() => {
    if (!turn) return
    const cancel = () => turn.cancel()
    window.addEventListener("pagehide", cancel)
    return () => {
      window.removeEventListener("pagehide", cancel)
      cancel()
    }
  }, [turn])

  function stepTurn(scope: TurnScope, event: TurnProgressEvent) {
    setStoredProgress((prev) => stepProgress(prev, scope, event))
  }

  function markAnswerFinished(which: "reply" | "goodbye") {
    if (!turn) return
    stepTurn(turn, which === "reply" ? "reply-finished" : "goodbye-finished")
  }

  function refreshLog(attempts: number) {
    setReconcile({ attempts })
    startTransition(() => {
      router.refresh()
    })
  }

  // Retry while the live row's id is still missing from the refreshed log.
  const isReconciling = state.live?.phase === "reconciling"
  const attempts = reconcile?.attempts ?? 0
  useEffect(() => {
    if (!isReconciling || attempts === 0 || attempts >= MAX_REFRESH_ATTEMPTS) {
      return
    }
    if (isPending) return
    const timer = setTimeout(
      () => refreshLog(attempts + 1),
      REFRESH_RETRY_DELAY_MS
    )
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReconciling, attempts, isPending])

  const refreshNotice =
    isReconciling && attempts >= MAX_REFRESH_ATTEMPTS && !isPending
      ? REFRESH_NOTICE
      : null

  async function ask(question: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    setReconcile(null)

    turn?.cancel()
    const scope = createTurnScope()
    activeScopeRef.current = scope
    setTurn(scope)
    let opened = false
    let done = false
    let closing = false

    function handleFrame(frame: StreamFrame) {
      if (frame.type === "chunk") {
        // The board answers with one word and the spirit's paragraph is no
        // longer shown (spirit-voices design, Route A). The server still sends
        // chunk frames, so the protocol and its tests are unchanged, and the
        // client ignores them. The stream ending is still what finishes a
        // closing turn.
        return
      }
      if (frame.type === "board") {
        // Before done: the reply's board answer. After a closing done: the
        // final one. Anything else, or an invalid answer, is dropped.
        if (!isValidBoardAnswer(frame.answer)) return
        if (!done) {
          dispatch({ type: "board", answer: frame.answer })
          stepTurn(scope, "board-accepted")
        } else if (closing)
          dispatch({ type: "final-board", answer: frame.answer })
        return
      }
      done = true
      closing = frame.closing
      dispatch({ type: "done", exchangeId: frame.exchangeId })
      setVeilOverride(frame.veilThickness)
      if (frame.closing) setStatusOverride("closing")
      else refreshLog(1)
    }

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
        signal: scope.signal,
      })
      if (response.status === 401) {
        router.replace("/")
        return
      }
      if (response.status !== 200 || !response.body) {
        setError(errorForStatus(response.status))
        return
      }

      dispatch({
        type: "open",
        question,
        spiritId: initial.spiritId,
        spiritName: initial.spiritName,
      })
      opened = true

      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader()
      let buffer = ""
      for (;;) {
        const { value, done: finished } = await reader.read()
        if (finished) break
        const decoded = decodeFrames(buffer + value)
        buffer = decoded.rest
        decoded.frames.forEach(handleFrame)
      }
      if (!done) throw new Error("Stream ended without done")
    } catch (caught) {
      const aborted =
        scope.cancelled ||
        (caught instanceof DOMException && caught.name === "AbortError")
      if (!done) {
        if (opened) {
          dispatch({ type: "fail" })
          // Nothing will spell any more, so the log may show its word.
          stepTurn(scope, "reply-finished")
        }
        // A cancelled turn is not an error to show.
        if (!aborted) setError(GENERIC_ERROR)
      }
    } finally {
      if (!done && opened) {
        // Reconcile with whatever the server may have recorded.
        refreshLog(MAX_REFRESH_ATTEMPTS)
      } else if (done && closing) {
        // Deferred until the final segment ended (or failed).
        setStatusOverride("closed")
        refreshLog(1)
      }
      // A newer ask owns the flags once it has replaced this scope.
      if (activeScopeRef.current === scope) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }

  return (
    <SeanceStreamContext
      value={{
        initial,
        state,
        dispatch,
        sessionStatus: statusOverride ?? initial.status,
        veilThickness: veilOverride ?? initial.veilThickness,
        reducedMotion,
        busy,
        error,
        refreshNotice,
        turn,
        answerPhase: progress.replyAnswer,
        goodbyeDone: progress.goodbyeDone,
        markAnswerFinished,
        ask,
      }}
    >
      {children}
    </SeanceStreamContext>
  )
}
