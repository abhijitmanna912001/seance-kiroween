"use client"

import { useLayoutEffect, type ReactNode } from "react"
import { GhostIcon } from "@phosphor-icons/react"

import { LiveExchangeRow } from "@/components/seance/live-exchange-row"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { visibleLiveExchange } from "@/lib/stream/live-exchange"

type SpiritLogShellProps = {
  /** Ids of the recorded Exchanges rendered in `children`. */
  recordedIds: readonly string[]
  recordedCount: number
  children: ReactNode
}

export function SpiritLogShell({
  recordedIds,
  recordedCount,
  children,
}: SpiritLogShellProps) {
  const { state, dispatch, answerPhase } = useSeanceStream()
  const live = visibleLiveExchange(state, recordedIds)

  useLayoutEffect(() => {
    dispatch({ type: "reconciled", recordedIds })
  }, [dispatch, recordedIds])

  return (
    // `data-live` and `data-pending` drive the newest word: it stays invisible
    // while the planchette is still spelling it (see ExchangeCard).
    <div
      className="group/log flex flex-col gap-3"
      data-live={live ? "true" : "false"}
      data-pending={answerPhase === "spelling" ? "true" : "false"}
    >
      {live ? <LiveExchangeRow live={live} /> : null}
      {recordedCount === 0 && !live ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <GhostIcon aria-hidden="true" className="size-4 shrink-0" />
          The log is silent. No voice has yet crossed the veil.
        </p>
      ) : null}
      {children}
    </div>
  )
}
