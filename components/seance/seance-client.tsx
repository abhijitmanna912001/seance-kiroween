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
  const abortRef = useRef<AbortController | null>(null)
  const busyRef = useRef(false)

  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion
  )

  // Hiding the route under <Activity> runs this cleanup without unmounting,
  // so abort is tied to the effect, and also to pagehide.
  useEffect(() => {
    const abort = () => abortRef.current?.abort()
    window.addEventListener("pagehide", abort)
    return () => {
      window.removeEventListener("pagehide", abort)
      abort()
    }
  }, [])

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

    const controller = new AbortController()
    abortRef.current = controller
    let opened = false
    let done = false
    let closing = false

    function handleFrame(frame: StreamFrame) {
      if (frame.type === "chunk") {
        dispatch({
          type: frame.segment === "reply" ? "reply-chunk" : "final-chunk",
          chunk: frame.chunk,
        })
        return
      }
      // Board frames are routed in task 10.4; ignore them for now.
      if (frame.type === "board") return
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
        signal: controller.signal,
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
    } catch {
      if (!done) {
        if (opened) dispatch({ type: "fail" })
        setError(GENERIC_ERROR)
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null
      if (!done && opened) {
        // Reconcile with whatever the server may have recorded.
        refreshLog(MAX_REFRESH_ATTEMPTS)
      } else if (done && closing) {
        // Deferred until the final segment ended (or failed).
        setStatusOverride("closed")
        refreshLog(1)
      }
      busyRef.current = false
      setBusy(false)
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
        ask,
      }}
    >
      {children}
    </SeanceStreamContext>
  )
}
