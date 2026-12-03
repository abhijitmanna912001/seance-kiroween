/**
 * Pure scheduling logic for the Poetic_Reveal (Requirements 10.2, 10.5, 10.9).
 * No React, timers, Date or randomness: `components/seance/poetic-reveal.tsx`
 * drives it through `scope.setTimeout`.
 */
import { splitRevealWords, wordStartOffsetMs } from "@/lib/board/reveal"
import { computeRevealTiming } from "@/lib/board/timing"

/** Re-check delay when the next scheduled word is not complete yet. */
export const REVEAL_POLL_MS = 50

/**
 * Number of leading Reveal_Words that cannot grow any more. Every word but the
 * last is complete. The last is complete once the segment is `complete` or the
 * text ends with whitespace.
 */
export function completeWordCount(text: string, complete: boolean): number {
  const total = splitRevealWords(text).length
  if (total === 0) return 0
  if (complete || /\s$/u.test(text)) return total
  return total - 1
}

export type RevealStep =
  /** Nothing is left to reveal and nothing more will arrive. */
  | { kind: "done" }
  /** Word `revealedCount` is not complete yet: check again after `delayMs`. */
  | { kind: "poll"; delayMs: number }
  /** Reveal word `revealedCount` now, then wait `delayMs` before the next step. */
  | { kind: "reveal"; delayMs: number }

/**
 * Decides what happens when a reveal timer fires with `revealedCount` words
 * already shown, `elapsedMs` after the reveal started (the sum of the delays
 * returned so far). Word `k` is due at `k * revealIntervalMs`, and the interval
 * depends on the final word count (Requirement 10.3), so it is only used once
 * the segment is `complete`. Until then only word 0 (due at offset 0) can be
 * revealed. Start times therefore depend only on the final text and
 * Board_Timing, never on how the text was chunked (Requirement 10.9). A word
 * that is not complete in time is revealed late, at the first step after it is.
 */
export function nextRevealStep(
  text: string,
  complete: boolean,
  revealedCount: number,
  reducedMotion: boolean,
  elapsedMs: number
): RevealStep {
  const total = splitRevealWords(text).length
  if (revealedCount >= total) {
    return complete
      ? { kind: "done" }
      : { kind: "poll", delayMs: REVEAL_POLL_MS }
  }
  if (revealedCount >= completeWordCount(text, complete)) {
    return { kind: "poll", delayMs: REVEAL_POLL_MS }
  }
  const poll: RevealStep = { kind: "poll", delayMs: REVEAL_POLL_MS }
  if (revealedCount === 0) {
    if (!complete) return { kind: "reveal", delayMs: REVEAL_POLL_MS }
    const { revealIntervalMs } = computeRevealTiming(total, reducedMotion)
    return {
      kind: "reveal",
      delayMs: Math.max(0, revealIntervalMs - elapsedMs),
    }
  }
  if (!complete) return poll
  const { revealIntervalMs } = computeRevealTiming(total, reducedMotion)
  const due = wordStartOffsetMs(revealedCount, revealIntervalMs)
  if (elapsedMs < due) return { kind: "poll", delayMs: due - elapsedMs }
  return {
    kind: "reveal",
    delayMs: Math.max(
      0,
      wordStartOffsetMs(revealedCount + 1, revealIntervalMs) - elapsedMs
    ),
  }
}
