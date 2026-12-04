/**
 * Pure helpers for the Poetic_Reveal (Requirements 10.2, 10.3, 10.5, 10.9).
 * No React, timers, Date or randomness: the reveal controller in
 * DORMANT: no component renders the Poetic_Reveal any more (spirit-voices,
 * Route A). The code and its tests are kept on purpose.
 */

/**
 * Splits text into Reveal_Words: maximal runs of non-whitespace characters.
 * `\s` is Unicode-aware in JavaScript (NBSP, U+2028, U+3000 and so on).
 * Empty and whitespace-only text give an empty array.
 */
export function splitRevealWords(text: string): string[] {
  return text.match(/\S+/gu) ?? []
}

/**
 * Start offset of the Reveal_Word at `index`, measured from the start of the
 * Poetic_Reveal: `index * revealIntervalMs`. Depends only on the index and
 * Board_Timing, never on chunk arrival times.
 */
export function wordStartOffsetMs(
  index: number,
  revealIntervalMs: number
): number {
  return index * revealIntervalMs
}
