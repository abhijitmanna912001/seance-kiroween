"use client"

import { useState } from "react"

import { OuijaBoard } from "@/components/seance/ouija-board"
import { useSoundEngineEvents } from "@/components/sound/use-sound-engine-events"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import { boardPhase, veilAtmosphere } from "@/lib/board/atmosphere"
import { FAREWELL_TEXT, farewellVisible } from "@/lib/board/farewell"
import type { LiveExchange } from "@/lib/stream/live-exchange"

/**
 * Announces a finished board answer to assistive technology. Visually hidden:
 * sighted users see the word in the Spirit Log, not a label.
 */
function BoardSpelled({ answer }: { answer: string }) {
  return <p className="sr-only">{`${BOARD_SPELLED_PREFIX}${answer}`}</p>
}

/**
 * The spirit board. The ouija face is decorative and hidden from assistive
 * technology. The message area below it is the only aria-live region on the
 * screen. It holds the visually hidden announcements: what the board spelled
 * (for the reply and for GOODBYE) and, once the séance is over, the plain
 * farewell line. The spirit's paragraph is not rendered anywhere.
 *
 * Stages of a question: the board spells the answer. For a closing exchange
 * GOODBYE is held until the reply's answer is done, then it plays.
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
    turn,
    answerPhase,
    goodbyeDone,
    markAnswerFinished,
  } = useSeanceStream()
  // The last live exchange, kept after the log takes over so the board keeps
  // its answer while the stored entry replaces the live row.
  const [lastLive, setLastLive] = useState<LiveExchange | null>(null)
  if (state.live && state.live !== lastLive) setLastLive(state.live)

  // A failed stream drops its live exchange. A done one stays until replaced.
  const shown =
    state.live ?? (lastLive?.phase === "reconciling" ? lastLive : null)
  const replyAnswer = shown?.boardAnswer ?? null
  // Done when the sequence finished, or when the exchange completed without a
  // valid answer, so nothing is left to wait for.
  const replyFinished =
    answerPhase === "done" ||
    (answerPhase === "none" && shown !== null && shown.phase !== "streaming")

  const finalAnswer = state.finalBoardAnswer
  // The final board answer is held until the reply's answer is done.
  const finalAnswerReleased = replyFinished ? finalAnswer : null
  const playingFinal = finalAnswerReleased !== null
  const sequenceAnswer = finalAnswerReleased ?? replyAnswer
  const sequenceActive = playingFinal
    ? !goodbyeDone
    : replyAnswer !== null && !replyFinished
  const active = turn !== null && sequenceActive

  const streaming = busy || state.live?.phase === "streaming"
  const levels = veilAtmosphere(veilThickness)
  const phase = boardPhase(sessionStatus, veilThickness)
  const farewell = farewellVisible({
    sessionStatus,
    initialStatus: initial.status,
    goodbyeDone,
  })
  const hasAnswer = replyAnswer !== null || finalAnswer !== null
  const { reportBoardEvent } = useSoundEngineEvents({
    veilThickness,
    closing: phase === "closing",
    closed: phase === "closed",
    turn,
  })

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
        boardAnswer={sequenceAnswer}
        active={active}
        onSequenceFinished={() =>
          markAnswerFinished(playingFinal ? "goodbye" : "reply")
        }
        phase={phase}
        levels={levels}
        reducedMotion={reducedMotion}
        reportBoardEvent={reportBoardEvent}
      />
      <div
        aria-live="polite"
        aria-atomic="false"
        aria-busy={streaming}
        className="mx-auto flex min-h-14 w-full max-w-[62ch] flex-col gap-2 px-1 pb-1 font-heading text-lg leading-relaxed tracking-wide sm:text-xl"
      >
        {replyAnswer !== null && answerPhase === "done" ? (
          <BoardSpelled answer={replyAnswer} />
        ) : null}
        {finalAnswer !== null && goodbyeDone ? (
          <BoardSpelled answer={finalAnswer} />
        ) : null}
        {farewell ? <p className="sr-only">{FAREWELL_TEXT}</p> : null}
        {!hasAnswer && !error && !farewell ? (
          <p className="text-sm text-muted-foreground">
            The board waits in silence.
          </p>
        ) : null}
        {error ? <p className="text-destructive">{error}</p> : null}
      </div>
    </section>
  )
}
