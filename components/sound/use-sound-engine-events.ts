"use client"

import { useEffect, useRef } from "react"

import { useSound } from "@/components/sound/sound-provider"
import type { TurnScope } from "@/lib/board/turn-scope"
import { soundMapping, veilCrossings } from "@/lib/sound/mapping"

export type BoardSoundEvent =
  | { type: "hesitate"; durationMs: number }
  | { type: "glide"; durationMs: number; x?: number; distance?: number }
  | { type: "glow"; durationMs?: number }
  | { type: "word" }
  | { type: "drift-off" }

interface Input {
  veilThickness: number
  /** True while the board phase is "closing". */
  closing: boolean
  turn: TurnScope | null
  /**
   * True for a session that is already closed. It plays nothing: no heartbeat
   * and a silent ambient layer (Req 7.3). Optional; defaults to false.
   */
  closed?: boolean
}

/** Sound must never throw into the board. */
function guard(fn: () => void) {
  try {
    fn()
  } catch {
    // Dropped on purpose.
  }
}

/**
 * Forwards board, veil and phase changes to the audio engine. No component
 * state is touched, so a board event causes no re-render. Every engine call
 * is guarded.
 */
export function useSoundEngineEvents({
  veilThickness,
  closing,
  turn,
  closed = false,
}: Input): { reportBoardEvent(event: BoardSoundEvent): void } {
  const { engineRef, audioActive } = useSound()
  const closingBegunRef = useRef(false)
  const previousVeilRef = useRef<number | null>(null)
  const previousClosingRef = useRef<boolean | null>(null)

  // A reload of a closed session, or of a closing one with no turn to play,
  // has no closing fade coming, so it stays quiet.
  const quiet = closed || (closing && turn === null)

  // Called from the driver's timers and the reveal loop, never from render.
  // It reads `turn` and `audioActive` from the render that created it, and the
  // board mirrors the latest function, so skipped and cancelled are read live.
  function reportBoardEvent(event: BoardSoundEvent) {
    guard(() => {
      if (event.type === "drift-off") {
        // A skipped GOODBYE still fades out. A cancelled turn is over.
        if (turn?.cancelled) return
        closingBegunRef.current = true
        if (audioActive) engineRef.current?.closingFade()
        return
      }
      const engine = engineRef.current
      if (!engine || !audioActive) return
      if (!turn || turn.skipped || turn.cancelled) return
      if (closingBegunRef.current) return
      switch (event.type) {
        case "hesitate":
          engine.playHesitation(event.durationMs)
          break
        case "glide":
          if (event.x === undefined && event.distance === undefined) {
            engine.playSlide(event.durationMs)
          } else {
            engine.playSlide(event.durationMs, {
              x: event.x,
              distance: event.distance,
            })
          }
          break
        case "glow":
          engine.playChime(event.durationMs)
          break
        case "word":
          engine.playWordTick()
          break
      }
    })
  }

  // Skip fades live Event_Sounds over 150 ms. Cancel, a changed turn and
  // unmount release them within 30 ms.
  useEffect(() => {
    closingBegunRef.current = false
    if (!turn) return
    const release = (mode: "skip" | "cancel") =>
      guard(() => engineRef.current?.releaseEventSounds(mode))
    const onAbort = () => release("cancel")
    const offSkip = turn.onSkip(() => release("skip"))
    turn.signal.addEventListener("abort", onAbort)
    return () => {
      offSkip()
      turn.signal.removeEventListener("abort", onAbort)
      release("cancel")
    }
  }, [turn, engineRef])

  // Ambient level, creaks on a falling veil, and the heartbeat. The previous
  // veil is tracked even while sound is off, so turning sound on later plays
  // no creak for a drop that already happened.
  useEffect(() => {
    const previous = previousVeilRef.current
    previousVeilRef.current = veilThickness
    const engine = engineRef.current
    if (!engine || !audioActive) return
    guard(() => {
      if (quiet) {
        engine.setHeartbeatActive(false)
        engine.closingFade()
        return
      }
      engine.setVeil(veilThickness)
      if (previous !== null) {
        for (
          let i = 0;
          i < veilCrossings(previous, veilThickness).length;
          i++
        ) {
          engine.playCreak()
        }
      }
      engine.setHeartbeatActive(soundMapping(veilThickness).heartbeatBpm > 0)
    })
  }, [veilThickness, audioActive, quiet, engineRef])

  // The swell plays only on a transition into closing, never on a mount that
  // is already closing.
  useEffect(() => {
    const was = previousClosingRef.current
    previousClosingRef.current = closing
    if (was !== false || !closing || !audioActive) return
    guard(() => engineRef.current?.playSwell())
  }, [closing, audioActive, engineRef])

  return { reportBoardEvent }
}
