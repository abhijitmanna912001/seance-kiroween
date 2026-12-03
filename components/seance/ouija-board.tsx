"use client"

import { useEffect, useRef, type CSSProperties } from "react"
import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  useVelocity,
} from "motion/react"
import type { VeilAtmosphereLevels, BoardPhase } from "@/lib/board/atmosphere"
import { createBoardDriver, type BoardDriver } from "@/lib/board/driver"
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
  LETTER_GLOW_DELAY_MS,
  LETTER_GLOW_MS,
  PLANCHETTE_GLIDE_MS,
} from "@/lib/board/timing"
import { cn } from "@/lib/utils"

const VIEW_BOX = `0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`
const PLANCHETTE_SPRING = {
  type: "spring",
  duration: PLANCHETTE_GLIDE_MS / 1000,
  bounce: 0.2,
} as const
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
  /** Reply and final message so far. Only new characters drive the board. */
  reply: string
  finalText: string
  phase: BoardPhase
  levels: VeilAtmosphereLevels
  reducedMotion: boolean
}

/**
 * Decorative board. Hidden from assistive technology: the reply text next to
 * it is the accessible version. Streaming text never re-renders the printed
 * face; the planchette and glows are driven imperatively through motion
 * values and the Web Animations API (transform and opacity only).
 */
export function OuijaBoard({
  reply,
  finalText,
  phase,
  levels,
  reducedMotion,
}: OuijaBoardProps) {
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
  const initialPhase = useRef(phase)
  const seen = useRef<{ reply: number | null; final: number | null }>({
    reply: null,
    final: null,
  })

  useEffect(() => {
    reducedRef.current = reducedMotion
  }, [reducedMotion])

  function registerGlow(key: string, node: SVGGElement | null) {
    if (node) glowNodes.current.set(key, node)
    else glowNodes.current.delete(key)
  }

  const driverRef = useRef<BoardDriver | null>(null)

  useEffect(() => {
    const driver = createBoardDriver({
      moveTo(position) {
        if (reducedRef.current) {
          x.set(position.x)
          y.set(position.y)
          return
        }
        animate(x, position.x, PLANCHETTE_SPRING)
        animate(y, position.y, PLANCHETTE_SPRING)
      },
      glow(key) {
        const node = glowNodes.current.get(key)
        if (!node || typeof node.animate !== "function") return
        const reduced = reducedRef.current
        node.animate(
          reduced
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }],
          {
            duration: LETTER_GLOW_MS,
            delay: reduced ? 0 : LETTER_GLOW_DELAY_MS,
            easing: "ease-out",
          }
        )
      },
      driftOff() {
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
    })
    driverRef.current = driver
    return () => {
      driver.dispose()
      driverRef.current = null
    }
  }, [x, y, planchetteOpacity, faceOpacity])

  // Feed only the characters that arrived since the last render. The first
  // run seeds the counters, so a reloaded message is not replayed.
  useEffect(() => {
    const driver = driverRef.current
    if (!driver) return
    for (const [kind, text] of [
      ["reply", reply],
      ["final", finalText],
    ] as const) {
      const previous = seen.current[kind]
      if (previous === null) {
        seen.current[kind] = text.length
        continue
      }
      let from = previous
      if (text.length < previous) {
        driver.reset()
        from = 0
      }
      if (text.length > from) driver.push(text.slice(from))
      seen.current[kind] = text.length
    }
  }, [reply, finalText])

  useEffect(() => {
    if (phase === "closing") {
      if (reducedRef.current) faceOpacity.set(CLOSING_OPACITY)
      else animate(faceOpacity, CLOSING_OPACITY, { duration: CLOSING_FADE_S })
    }
    if (phase === "closed" && initialPhase.current !== "closed") {
      driverRef.current?.closed()
    }
  }, [phase, faceOpacity])

  const motionOn = !reducedMotion
  const stageStyle = {
    "--glitch": levels.glitch,
    "--flicker": levels.flicker,
    "--vignette-scale": levels.vignetteScale,
  } as CSSProperties

  return (
    <div
      aria-hidden="true"
      style={stageStyle}
      className={cn(
        "relative overflow-hidden rounded-xl",
        motionOn && levels.glitch > 0 && "board-glitch"
      )}
    >
      <motion.div style={{ opacity: faceOpacity }} className="relative">
        <div className={cn(motionOn && levels.flicker > 0 && "board-flicker")}>
          <BoardFace registerGlow={registerGlow} />
        </div>
        <div className="board-candle pointer-events-none absolute inset-0 rounded-xl" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
          <div className="vignette-layer" />
        </div>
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
  )
}
