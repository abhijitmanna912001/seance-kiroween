"use client"

import { use } from "react"

import { LiveExchangeRow } from "@/components/seance/live-exchange-row"
import { SeanceStreamContext } from "@/components/seance/seance-stream-context"
import { visibleLiveExchange } from "@/lib/stream/live-exchange"

/**
 * Suspense fallback for the Spirit_Log. Also renders the live row, so a reply
 * that starts while the log is still loading stays visible. Outside
 * SeanceClient (the page skeleton) there is no context and no live row.
 */
export function ApparitionFallback() {
  const stream = use(SeanceStreamContext)
  const live = stream ? visibleLiveExchange(stream.state, []) : null

  return (
    <div className="flex flex-col gap-3">
      {live ? <LiveExchangeRow live={live} /> : null}
      <div
        role="status"
        aria-label="The spirit log is materialising…"
        className="flex flex-col gap-3"
      >
        {[0, 1].map((index) => (
          <div
            key={index}
            aria-hidden="true"
            className="animate-pulse-glow rounded-xl border border-dashed border-border bg-card/40 p-4 motion-reduce:animate-none"
          >
            <div className="h-3 w-1/3 rounded-full bg-muted" />
            <div className="mt-3 h-3 w-5/6 rounded-full bg-muted" />
            <div className="mt-2 h-3 w-2/3 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  )
}
