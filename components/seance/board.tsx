"use client"

import { ApparitionText } from "@/components/seance/apparition-text"
import { OuijaBoard } from "@/components/seance/ouija-board"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { boardPhase, veilAtmosphere } from "@/lib/board/atmosphere"

/**
 * The spirit board. The ouija face is decorative and hidden from assistive
 * technology. The message area below it is the only aria-live region on the
 * screen and holds the real reply text, which stays readable at every veil
 * level: the haunting effects never touch it.
 */
export function Board() {
  const {
    state,
    reducedMotion,
    busy,
    error,
    initial,
    sessionStatus,
    veilThickness,
  } = useSeanceStream()
  const reply = state.live?.reply ?? ""
  // On reload of a closing or closed Session the full message is stored.
  const finalText = state.finalText || (initial.finalMessage ?? "")
  const hasText = reply.length > 0 || finalText.length > 0
  const streaming = busy || state.live?.phase === "streaming"
  const levels = veilAtmosphere(veilThickness)
  const phase = boardPhase(sessionStatus, veilThickness)

  return (
    <section
      aria-label="Spirit board"
      className="relative flex flex-col gap-3 rounded-xl border border-border bg-card/80 p-3 text-card-foreground shadow-lg sm:p-5"
    >
      <p
        aria-hidden="true"
        className="animate-breathe text-center font-heading text-lg tracking-widest text-glow motion-reduce:animate-none"
      >
        {initial.spiritName}
      </p>
      <OuijaBoard
        reply={reply}
        finalText={finalText}
        phase={phase}
        levels={levels}
        reducedMotion={reducedMotion}
      />
      <div
        aria-live="polite"
        aria-atomic="false"
        aria-busy={streaming}
        className="mx-auto flex min-h-14 w-full max-w-[62ch] flex-col gap-2 px-1 pb-1 font-heading text-lg leading-relaxed tracking-wide sm:text-xl"
      >
        {reply ? <ApparitionText text={reply} /> : null}
        {finalText ? (
          <ApparitionText text={finalText} className="text-glow italic" />
        ) : null}
        {!hasText && !error ? (
          <p className="text-sm text-muted-foreground">
            The board waits in silence.
          </p>
        ) : null}
        {error ? <p className="text-destructive">{error}</p> : null}
      </div>
    </section>
  )
}
