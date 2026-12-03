"use client"

import { useEffect, useRef, useState } from "react"
import { motion } from "motion/react"

import { splitRevealWords } from "@/lib/board/reveal"
import { completeWordCount, nextRevealStep } from "@/lib/board/reveal-schedule"
import { WORD_FADE_DURATION_MS } from "@/lib/board/timing"
import type { TurnScope } from "@/lib/board/turn-scope"
import { cn } from "@/lib/utils"

type PoeticRevealProps = {
  /** Full text received so far (may still be growing). */
  text: string
  /** True once no more text will arrive for this segment. */
  complete: boolean
  /** Gate: nothing is rendered or scheduled until this is true. */
  canStart: boolean
  reducedMotion: boolean
  /** Every timer goes through `scope.setTimeout`. */
  scope: TurnScope
  /** Called once all words are shown, by playing out or by Skip. */
  onRevealFinished?: () => void
  className?: string
}

/**
 * Reveals text word by word. A word shows only once it cannot grow any more,
 * paced by Board_Timing and independent of chunk arrival times. Each word is
 * its own span that fades in (opacity only, instant under reduced motion).
 */
export function PoeticReveal({
  text,
  complete,
  canStart,
  reducedMotion,
  scope,
  onRevealFinished,
  className,
}: PoeticRevealProps) {
  const [revealedCount, setRevealedCount] = useState(0)
  // A Skip that happened before this reveal mounted still applies.
  const [revealAll, setRevealAll] = useState(scope.skipped)

  const latest = useRef({ text, complete })
  const finishedRef = useRef(onRevealFinished)
  useEffect(() => {
    latest.current = { text, complete }
    finishedRef.current = onRevealFinished
  })

  const words = splitRevealWords(text)
  const completeCount = completeWordCount(text, complete)
  const armed = canStart && completeCount > 0

  useEffect(() => scope.onSkip(() => setRevealAll(true)), [scope])

  useEffect(() => {
    if (!armed) return
    let revealed = 0
    let stopped = false
    let elapsed = 0
    function step() {
      if (stopped) return
      const { text: t, complete: c } = latest.current
      const next = nextRevealStep(t, c, revealed, reducedMotion, elapsed)
      if (next.kind === "done") return
      if (next.kind === "reveal") {
        revealed += 1
        setRevealedCount(revealed)
      }
      elapsed += next.delayMs
      scope.setTimeout(step, next.delayMs)
    }
    // The first word is due at offset 0; later words follow the chain.
    step()
    return () => {
      stopped = true
    }
  }, [armed, reducedMotion, scope])

  const visible = canStart
    ? Math.min(revealAll ? completeCount : revealedCount, completeCount)
    : 0
  const instant = reducedMotion || revealAll
  const finished =
    canStart && complete && words.length > 0 && visible >= words.length

  useEffect(() => {
    if (finished) finishedRef.current?.()
  }, [finished])

  return (
    <p className={cn(className)}>
      {words.slice(0, visible).map((word, index) => (
        <span key={index}>
          {index > 0 ? " " : null}
          <motion.span
            initial={instant ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{
              duration: instant ? 0 : WORD_FADE_DURATION_MS / 1000,
              ease: "easeOut",
            }}
            className="inline-block"
          >
            {word}
          </motion.span>
        </span>
      ))}
    </p>
  )
}
