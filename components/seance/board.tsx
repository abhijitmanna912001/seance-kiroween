"use client"

import { Eye } from "@phosphor-icons/react"

import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { cn } from "@/lib/utils"

/**
 * Ouija-style surface and the only aria-live region on the screen. It shows
 * the streaming reply and the Final_Message as chunks arrive. The planchette
 * remounts on every chunk (keyed by the received length), so its animation is
 * driven by chunk arrival alone and adds no per-character delay.
 */
export function Board() {
  const { state, reducedMotion, busy, error, initial } = useSeanceStream()

  const reply = state.live?.reply ?? ""
  // On reload of a closing or closed Session the full message is stored.
  const finalText = state.finalText || (initial.finalMessage ?? "")
  const chunkKey = reply.length + finalText.length
  const hasText = reply.length > 0 || finalText.length > 0
  const streaming = busy || state.live?.phase === "streaming"

  return (
    <section
      aria-label="Spirit board"
      className="relative flex min-h-48 flex-col gap-4 rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg"
    >
      <div
        aria-live="polite"
        aria-atomic="false"
        aria-busy={streaming}
        className="flex min-h-24 flex-col gap-4 font-heading text-xl leading-relaxed tracking-wide"
      >
        {reply ? <p>{reply}</p> : null}
        {finalText ? <p className="text-primary italic">{finalText}</p> : null}
        {!hasText && !error ? (
          <p className="text-sm text-muted-foreground">
            The board waits in silence.
          </p>
        ) : null}
        {error ? <p className="text-destructive">{error}</p> : null}
      </div>
      <div
        aria-hidden="true"
        className="flex h-8 items-center text-muted-foreground"
      >
        <span
          key={chunkKey}
          className={cn(
            "inline-flex",
            streaming && !reducedMotion && "animate-planchette"
          )}
        >
          <Eye size={28} weight="duotone" />
        </span>
      </div>
    </section>
  )
}
