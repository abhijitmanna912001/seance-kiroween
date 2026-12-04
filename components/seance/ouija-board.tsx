"use client"

import { useEffect, useRef, type CSSProperties } from "react"
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  useVelocity,
} from "motion/react"
import type { BoardSoundEvent } from "@/components/sound/use-sound-engine-events"
import type { VeilAtmosphereLevels, BoardPhase } from "@/lib/board/atmosphere"
import { hauntProperties } from "@/lib/atmosphere/mapping"
import { Button } from "@/components/ui/button"
import { useSeanceStream } from "@/components/seance/seance-stream-context"
import {
  createBoardSequenceDriver,
  type BoardSequenceDriver,
} from "@/lib/board/driver"
import {
  ARC_GUIDES,
  BOARD_HEIGHT,
  BOARD_SLOTS,
  BOARD_WIDTH,
  OFF_BOARD_POSITION,
  REST_POSITION,
} from "@/lib/board/layout"
import {
  BOARD_FADE_MS,
  DRIFT_OFF_MS,
  DWELL_MS,
  HESITATION_MAX_MS,
  HESITATION_MIN_MS,
  computeSequenceTiming,
} from "@/lib/board/timing"
import { cn } from "@/lib/utils"

const VIEW_BOX = `0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`
/** Sideways wobble of the planchette while it hesitates, in board units. */
const HESITATE_AMPLITUDE = 0.7
/** Board opacity while the final message is being spoken. */
const CLOSING_OPACITY = 0.5
const CLOSING_FADE_S = 6
const CLOSED_OPACITY = 0.05

type RegisterGlow = (key: string, node: SVGGElement | null) => void

/** The printed board. Static, so it never re-renders while text streams. */
function BoardFace({ registerGlow }: { registerGlow: RegisterGlow }) {
  return (
    <svg
      viewBox={VIEW_BOX}
      className="block h-auto w-full"
      focusable="false"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="board-glow">
          <stop
            offset="0%"
            style={{ stopColor: "var(--glow)", stopOpacity: 0.9 }}
          />
          <stop
            offset="100%"
            style={{ stopColor: "var(--glow)", stopOpacity: 0 }}
          />
        </radialGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width={BOARD_WIDTH - 2}
        height={BOARD_HEIGHT - 2}
        rx="5"
        className="fill-card stroke-glow/40"
        strokeWidth="0.5"
      />
      <rect
        x="3.5"
        y="3.5"
        width={BOARD_WIDTH - 7}
        height={BOARD_HEIGHT - 7}
        rx="3.5"
        className="fill-none stroke-glow/20"
        strokeWidth="0.3"
      />
      {ARC_GUIDES.map((d) => (
        <path
          key={d}
          d={d}
          className="fill-none stroke-glow/25"
          strokeWidth="0.3"
          strokeDasharray="0.6 1.2"
        />
      ))}
      <g className="fill-none stroke-glow/60" strokeWidth="0.35">
        <circle cx="50" cy="9" r="3.4" />
        <circle cx="50" cy="9" r="1.1" className="fill-glow/60" />
        <path d="M 50 3.8 V 5.2 M 50 12.8 V 14.2 M 44.8 9 H 46.2 M 53.8 9 H 55.2" />
      </g>
      {BOARD_SLOTS.map((slot) => {
        const isWord = slot.key.length > 1
        const size = slot.key === "GOODBYE" ? 3.6 : isWord ? 5 : 4.4
        const label = {
          x: slot.x,
          y: slot.y,
          textAnchor: "middle" as const,
          dominantBaseline: "central" as const,
          fontSize: size,
          letterSpacing: isWord ? 0.5 : 0,
        }
        return (
          <g key={slot.key}>
            <text {...label} className="fill-muted-foreground font-heading">
              {slot.key}
            </text>
            <g
              ref={(node) => {
                registerGlow(slot.key, node)
                return () => registerGlow(slot.key, null)
              }}
              className="opacity-0"
            >
              <circle
                cx={slot.x}
                cy={slot.y}
                r={isWord ? 6.5 : 4.6}
                fill="url(#board-glow)"
              />
              <text {...label} className="fill-foreground font-heading">
                {slot.key}
              </text>
            </g>
          </g>
        )
      })}
    </svg>
  )
}

interface OuijaBoardProps {
  /** The Board_Answer to spell. A new non-null value starts a sequence. */
  boardAnswer: string | null
  /** True while a sequence or reveal runs: enables the Skip entry points. */
  active: boolean
  /** Called when the sequence finishes, by playing out or by Skip. */
  onSequenceFinished?: () => void
  phase: BoardPhase
  levels: VeilAtmosphereLevels
  reducedMotion: boolean
  /** Optional sound hook. Called from each actuator callback. */
  reportBoardEvent?: (event: BoardSoundEvent) => void
}

/**
 * Decorative board. Hidden from assistive technology: the reply text next to
 * it is the accessible version. Streaming text never re-renders the printed
 * face; the planchette and glows are driven imperatively through motion
 * values and the Web Animations API (transform and opacity only).
 */
export function OuijaBoard({
  boardAnswer,
  active,
  onSequenceFinished,
  phase,
  levels,
  reducedMotion,
  reportBoardEvent,
}: OuijaBoardProps) {
  const { turn, veilThickness } = useSeanceStream()
  const x = useMotionValue<number>(
    phase === "closed" ? OFF_BOARD_POSITION.x : REST_POSITION.x
  )
  const y = useMotionValue<number>(
    phase === "closed" ? OFF_BOARD_POSITION.y : REST_POSITION.y
  )
  const planchetteOpacity = useMotionValue(phase === "closed" ? 0 : 1)
  const faceOpacity = useMotionValue(
    phase === "closed"
      ? CLOSED_OPACITY
      : phase === "closing"
        ? CLOSING_OPACITY
        : 1
  )
  const tilt = useTransform(useVelocity(x), [-600, 0, 600], [-7, 0, 7])

  const glowNodes = useRef(new Map<string, SVGGElement>())
  const reducedRef = useRef(reducedMotion)
  const finishedRef = useRef(onSequenceFinished)
  const reportRef = useRef(reportBoardEvent)

  useEffect(() => {
    reducedRef.current = reducedMotion
    finishedRef.current = onSequenceFinished
    reportRef.current = reportBoardEvent
  }, [reducedMotion, onSequenceFinished, reportBoardEvent])

  function registerGlow(key: string, node: SVGGElement | null) {
    if (node) glowNodes.current.set(key, node)
    else glowNodes.current.delete(key)
  }

  const driverRef = useRef<BoardSequenceDriver | null>(null)

  useEffect(() => {
    // Timers of a disposed driver may still fire; this flag mutes them.
    let alive = true
    const driver = createBoardSequenceDriver({
      moveTo(position, durationMs = 0) {
        if (!alive) return
        reportRef.current?.({
          type: "glide",
          durationMs,
          x: position.x,
          distance: Math.hypot(position.x - x.get(), position.y - y.get()),
        })
        x.stop()
        y.stop()
        if (reducedRef.current || durationMs <= 0) {
          x.set(position.x)
          y.set(position.y)
          return
        }
        const glide = {
          type: "spring",
          duration: durationMs / 1000,
          bounce: 0.2,
        } as const
        animate(x, position.x, glide)
        animate(y, position.y, glide)
      },
      glow(key, durationMs = DWELL_MS) {
        if (!alive) return
        reportRef.current?.({ type: "glow", durationMs })
        // One highlight at a time, so a settled board shows a single letter.
        for (const other of glowNodes.current.values()) {
          if (typeof other.getAnimations !== "function") continue
          for (const running of other.getAnimations()) running.cancel()
        }
        const node = glowNodes.current.get(key)
        if (!node || typeof node.animate !== "function") return
        node.animate(
          reducedRef.current
            ? // Static highlight: fully lit for the dwell, no fade.
              [{ opacity: 1 }, { opacity: 1 }]
            : [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }],
          { duration: Math.max(durationMs, 1), easing: "ease-out" }
        )
      },
      driftOff() {
        if (!alive) return
        reportRef.current?.({ type: "drift-off" })
        x.stop()
        y.stop()
        if (reducedRef.current) {
          x.set(OFF_BOARD_POSITION.x)
          y.set(OFF_BOARD_POSITION.y)
          planchetteOpacity.set(0)
          faceOpacity.set(CLOSED_OPACITY)
          return
        }
        const drift = { duration: DRIFT_OFF_MS / 1000, ease: "easeIn" } as const
        animate(x, OFF_BOARD_POSITION.x, drift)
        animate(y, OFF_BOARD_POSITION.y, drift)
        animate(planchetteOpacity, 0, drift)
        animate(faceOpacity, CLOSED_OPACITY, {
          duration: BOARD_FADE_MS / 1000,
          ease: "easeInOut",
        })
      },
      hesitate(durationMs) {
        if (!alive) return
        reportRef.current?.({ type: "hesitate", durationMs })
        if (reducedRef.current || durationMs <= 0) return
        const from = x.get()
        animate(
          x,
          [
            from,
            from - HESITATE_AMPLITUDE,
            from + HESITATE_AMPLITUDE,
            from - HESITATE_AMPLITUDE / 2,
            from,
          ],
          { duration: durationMs / 1000, ease: "easeInOut" }
        )
      },
    })
    const unsubscribe = driver.onFinished(() => {
      reportRef.current?.({ type: "land" })
      finishedRef.current?.()
    })
    driverRef.current = driver
    return () => {
      alive = false
      unsubscribe()
      driverRef.current = null
    }
  }, [x, y, planchetteOpacity, faceOpacity])

  // Start a sequence when the answer changes to a non-null value. Nothing
  // happens before the first question, when there is no turn yet.
  useEffect(() => {
    const driver = driverRef.current
    // A cancelled turn (route hidden, then shown again) is never resumed.
    if (!driver || !turn || turn.cancelled || boardAnswer === null) return
    // The riser needs the planned length. The hesitation is sampled inside the
    // driver, so the middle of its range stands in for it.
    reportRef.current?.({
      type: "answer-plan",
      durationMs: computeSequenceTiming(boardAnswer, {
        reducedMotion: reducedRef.current,
        hesitationMs: (HESITATION_MIN_MS + HESITATION_MAX_MS) / 2,
      }).totalMs,
    })
    driver.play(boardAnswer, { reducedMotion: reducedRef.current, scope: turn })
    // Skip is one-shot per turn. A later stage (the GOODBYE of a closing
    // exchange) honors a Skip that already happened by settling at once.
    if (turn.skipped) driver.settle()
  }, [boardAnswer, turn])

  // Skip jumps the board to its final state.
  useEffect(() => {
    if (!turn) return
    return turn.onSkip(() => driverRef.current?.settle())
  }, [turn])

  // Escape skips from anywhere while active. A document listener does not
  // trap focus and works wherever the keyboard focus currently is.
  useEffect(() => {
    if (!active || !turn) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") turn?.skip()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [active, turn])

  useEffect(() => {
    if (phase === "closing") {
      if (reducedRef.current) faceOpacity.set(CLOSING_OPACITY)
      else animate(faceOpacity, CLOSING_OPACITY, { duration: CLOSING_FADE_S })
    }
  }, [phase, faceOpacity])

  const motionOn = !reducedMotion
  // --glitch drives the glitch effect. The --haunt-* properties drive the
  // board glow flicker (the vignette lives in SeanceAtmosphere).
  const stageStyle = {
    "--glitch": levels.glitch,
    ...hauntProperties(veilThickness),
  } as CSSProperties

  return (
    // Sized by viewport height (the board keeps its 100:72 ratio) and capped
    // at the column width, so board, reply, veil and input fit one screen.
    <div className="relative mx-auto w-full max-w-[max(20rem,calc((100dvh-30rem)*100/72))]">
      {/* The surface click is a pointer shortcut; Escape and the Skip button
        are the keyboard paths. Idle clicks do nothing. */}
      <div
        aria-hidden="true"
        style={stageStyle}
        onClick={active ? () => turn?.skip() : undefined}
        className={cn(
          "relative overflow-hidden rounded-xl",
          active && "cursor-pointer",
          motionOn && levels.glitch > 0 && "board-glitch"
        )}
      >
        <motion.div style={{ opacity: faceOpacity }} className="relative">
          <BoardFace registerGlow={registerGlow} />
          <div className="board-candle pointer-events-none absolute inset-0 rounded-xl" />
        </motion.div>
        <svg
          viewBox={VIEW_BOX}
          className="pointer-events-none absolute inset-0 size-full"
          focusable="false"
          aria-hidden="true"
        >
          <motion.g
            style={{
              x,
              y,
              opacity: planchetteOpacity,
              rotate: reducedMotion ? 0 : tilt,
            }}
          >
            <path
              d="M 0 -9.5 C 3 -6.5 9.5 -5 9.5 1.5 C 9.5 6.8 5.2 9.5 0 9.5 C -5.2 9.5 -9.5 6.8 -9.5 1.5 C -9.5 -5 -3 -6.5 0 -9.5 Z"
              className="fill-card/70 stroke-glow"
              strokeWidth="0.5"
            />
            <path
              d="M 0 -6.4 C 2 -4.6 6.4 -3.4 6.4 1.2 C 6.4 4.8 3.6 6.6 0 6.6 C -3.6 6.6 -6.4 4.8 -6.4 1.2 C -6.4 -3.4 -2 -4.6 0 -6.4 Z"
              className="fill-none stroke-glow/40"
              strokeWidth="0.25"
            />
            <circle
              r="3.4"
              className="fill-glow/10 stroke-glow"
              strokeWidth="0.45"
            />
          </motion.g>
        </svg>
      </div>
      {active ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => turn?.skip()}
          className="absolute right-2 bottom-2 z-30 bg-card/80"
        >
          Skip
        </Button>
      ) : null}
    </div>
  )
}
