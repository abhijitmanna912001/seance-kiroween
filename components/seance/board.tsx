"use client"

import { useState } from "react"

import { ApparitionText } from "@/components/seance/apparition-text"
import { OuijaBoard } from "@/components/seance/ouija-board"
import { PoeticReveal } from "@/components/seance/poetic-reveal"
import { useSoundEngineEvents } from "@/components/sound/use-sound-engine-events"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import { boardPhase, veilAtmosphere } from "@/lib/board/atmosphere"
import type { TurnScope } from "@/lib/board/turn-scope"
import type { LiveExchange } from "@/lib/stream/live-exchange"

/** Progress of the stages of one question. Reset whenever `turn` changes. */
interface Progress {
  turn: TurnScope | null
  /** Changes with every turn: the key that remounts the reveals. */
  id: number
  /** The reply's Planchette_Sequence finished (played out or skipped). */
  boardFinished: boolean
  /** The reply's Poetic_Reveal finished (played out or skipped). */
  replyDone: boolean
  /** The GOODBYE sequence finished (closing exchange only). */
  finalBoardFinished: boolean
  /** The final text's Poetic_Reveal finished. */
  finalDone: boolean
}

const FRESH: Omit<Progress, "turn" | "id"> = {
  boardFinished: false,
  replyDone: false,
  finalBoardFinished: false,
  finalDone: false,
}

function BoardSpelled({ answer }: { answer: string }) {
  return (
    <p className="font-mono text-sm tracking-normal text-muted-foreground">
      {`${BOARD_SPELLED_PREFIX}${answer}`}
    </p>
  )
}

/**
 * The spirit board. The ouija face is decorative and hidden from assistive
 * technology. The message area below it is the only aria-live region on the
 * screen and holds the real reply text, which stays readable at every veil
 * level: the haunting effects never touch it.
 *
 * Stages of a question: board sequence, then the reply's word reveal. For a
 * closing exchange the final board answer (GOODBYE) and the final text are
 * held until the reply reveal is done, then GOODBYE plays, then the final
 * text is revealed.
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
  } = useSeanceStream()
  const [progress, setProgress] = useState<Progress>({
    turn: null,
    id: 0,
    ...FRESH,
  })
  // The last live exchange, kept after the log takes over so a reveal that
  // is still running does not vanish when the exchange is recorded.
  const [lastLive, setLastLive] = useState<LiveExchange | null>(null)
  if (state.live && state.live !== lastLive) setLastLive(state.live)

  // A new turn starts every stage from scratch (derived during render).
  const fresh = progress.turn !== turn
  const p: Progress = fresh ? { turn, id: progress.id + 1, ...FRESH } : progress
  if (fresh) setProgress(p)

  function patch(change: Partial<Progress>) {
    setProgress((prev) => (prev.turn === turn ? { ...prev, ...change } : prev))
  }

  // A failed stream drops its partial reply. A done one stays until replaced.
  const shown =
    state.live ?? (lastLive?.phase === "reconciling" ? lastLive : null)
  const reply = shown?.reply ?? ""
  const replyAnswer = shown?.boardAnswer ?? null
  const replyComplete = shown !== null && shown.phase !== "streaming"
  // Nothing to reveal for an empty finished reply, so nothing to wait for.
  const replyDone = p.replyDone || (replyComplete && reply.trim().length === 0)
  const replyCanStart = p.boardFinished || replyAnswer === null

  // On reload of a closing or closed Session the full message is stored.
  const finalText = state.finalText || (initial.finalMessage ?? "")
  const finalAnswer = state.finalBoardAnswer
  // The final board answer is held until the reply reveal is done.
  const finalAnswerReleased = replyDone ? finalAnswer : null
  const finalCanStart = finalAnswer !== null ? p.finalBoardFinished : replyDone
  const finalComplete = !busy

  const hasText = reply.length > 0 || finalText.length > 0
  const streaming = busy || state.live?.phase === "streaming"
  const levels = veilAtmosphere(veilThickness)
  const phase = boardPhase(sessionStatus, veilThickness)
  const { reportBoardEvent } = useSoundEngineEvents({
    veilThickness,
    closing: phase === "closing",
    closed: phase === "closed",
    turn,
  })

  const sequenceAnswer = finalAnswerReleased ?? replyAnswer
  const playingFinal = finalAnswerReleased !== null
  const sequenceActive = playingFinal
    ? !p.finalBoardFinished
    : replyAnswer !== null && !p.boardFinished
  const revealActive =
    (reply.trim().length > 0 && !replyDone) ||
    (replyDone && finalText.length > 0 && !p.finalDone)
  const active = turn !== null && (sequenceActive || revealActive)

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
          patch(
            playingFinal
              ? { finalBoardFinished: true }
              : { boardFinished: true }
          )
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
        {replyAnswer !== null && p.boardFinished ? (
          <BoardSpelled answer={replyAnswer} />
        ) : null}
        {reply && turn ? (
          <PoeticReveal
            key={`reply-${p.id}`}
            text={reply}
            complete={replyComplete}
            canStart={replyCanStart}
            reducedMotion={reducedMotion}
            scope={turn}
            onRevealFinished={() => patch({ replyDone: true })}
          />
        ) : null}
        {finalAnswer !== null && p.finalBoardFinished ? (
          <BoardSpelled answer={finalAnswer} />
        ) : null}
        {finalText ? (
          turn ? (
            <PoeticReveal
              key={`final-${p.id}`}
              text={finalText}
              complete={finalComplete}
              canStart={finalCanStart}
              reducedMotion={reducedMotion}
              scope={turn}
              onRevealFinished={() => patch({ finalDone: true })}
              className="text-glow italic"
            />
          ) : (
            <ApparitionText text={finalText} className="text-glow italic" />
          )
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
