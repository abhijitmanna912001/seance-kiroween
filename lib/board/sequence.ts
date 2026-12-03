import { letterToPosition } from "@/lib/board/layout"
import { computeSequenceTiming } from "@/lib/board/timing"

export type PlanchetteEvent =
  | { kind: "hesitate"; atMs: number; durationMs: number }
  | { kind: "glide"; atMs: number; durationMs: number; target: string }
  | { kind: "dwell"; atMs: number; durationMs: number; target: string }
  | { kind: "wordPause"; atMs: number; durationMs: number }
  | { kind: "rest"; atMs: number }

const SINGLE_TARGET_ANSWERS = new Set(["YES", "NO", "GOODBYE"])

/**
 * Pure schedule builder. Every duration and offset comes from
 * computeSequenceTiming; this module defines no timing values of its own.
 */
export function buildSequence(
  boardAnswer: string,
  options: { reducedMotion: boolean; hesitationMs: number }
): PlanchetteEvent[] {
  const timing = computeSequenceTiming(boardAnswer, options)
  const events: PlanchetteEvent[] = []
  let cursor = 0

  if (!options.reducedMotion) {
    events.push({
      kind: "hesitate",
      atMs: cursor,
      durationMs: timing.hesitationMs,
    })
    cursor += timing.hesitationMs
  }

  const targets = SINGLE_TARGET_ANSWERS.has(boardAnswer)
    ? [boardAnswer]
    : Array.from(boardAnswer)

  for (const character of targets) {
    if (character === " ") {
      events.push({
        kind: "wordPause",
        atMs: cursor,
        durationMs: timing.wordPauseMs,
      })
      cursor += timing.wordPauseMs
      continue
    }
    const position = letterToPosition(character)
    if (position.kind === "slot") {
      events.push({
        kind: "glide",
        atMs: cursor,
        durationMs: timing.glideMs,
        target: position.key,
      })
      events.push({
        kind: "dwell",
        atMs: cursor + timing.glideMs,
        durationMs: timing.dwellMs,
        target: position.key,
      })
    }
    // A character without a slot emits no event but still takes its time.
    cursor += timing.glideMs + timing.dwellMs
  }

  events.push({ kind: "rest", atMs: timing.totalMs })
  return events
}
