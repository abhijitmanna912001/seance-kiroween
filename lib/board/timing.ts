// Nominal sequence values
export const GLIDE_MS = 900
export const DWELL_MS = 700
export const WORD_PAUSE_MS = 1100 // > DWELL_MS
export const HESITATION_MIN_MS = 600
export const HESITATION_MAX_MS = 1200

// Floors for scaling
export const MIN_GLIDE_MS = 250
export const MIN_DWELL_MS = 200
export const MIN_WORD_PAUSE_MS = 300

// Hard cap and reduced motion
export const BOARD_ANSWER_MAX_MS = 8000
export const REDUCED_DWELL_MS = 150 // <= 200 ms

// Reveal
export const WORD_INTERVAL_MS = 280
export const WORD_FADE_DURATION_MS = 600
export const MAX_REVEAL_DURATION_MS = 8000
export const REDUCED_REVEAL_DURATION_MS = 500 // <= 1000 ms

// Kept from the previous module, same names and values
export const BOARD_FADE_MS = 3000
export const DRIFT_OFF_MS = 3000
export const GOODBYE_HOLD_MS = 30 * 35 // 1050 ms, unchanged

// Legacy reveal-derived values, fixed to what they evaluated to before
// (REVEAL_DELAY_MS = 35). Still imported by the old driver and ouija-board.tsx.
/** Delay between two revealed characters (35). Remove in task 16.3. */
export const BOARD_REVEAL_DELAY_MS = 35
/** Spring duration for one planchette move (35 * 6). Remove in task 16.3. */
export const PLANCHETTE_GLIDE_MS = 210
/** Glow delay after a move starts (210 * 0.6). Remove in task 16.3. */
export const LETTER_GLOW_DELAY_MS = 126
/** Glow duration (35 * 14). Remove in task 16.3. */
export const LETTER_GLOW_MS = 490
/** Idle time before returning to rest (35 * 40). Remove in task 16.3. */
export const REST_AFTER_MS = 1400

export interface RevealTiming {
  revealIntervalMs: number
  revealDurationMs: number
}

/** Requirement 10.3, pure. n = number of Reveal_Words. */
export function computeRevealTiming(
  wordCount: number,
  reducedMotion: boolean
): RevealTiming {
  const n = wordCount
  if (reducedMotion) {
    if (n <= 0) {
      return { revealIntervalMs: 0, revealDurationMs: 0 }
    }
    return {
      revealIntervalMs: Math.min(
        WORD_INTERVAL_MS,
        REDUCED_REVEAL_DURATION_MS / n
      ),
      revealDurationMs: REDUCED_REVEAL_DURATION_MS,
    }
  }
  if (n <= 0) {
    return { revealIntervalMs: WORD_INTERVAL_MS, revealDurationMs: 0 }
  }
  if (n === 1) {
    return {
      revealIntervalMs: WORD_INTERVAL_MS,
      revealDurationMs: WORD_FADE_DURATION_MS,
    }
  }
  const revealIntervalMs = Math.min(
    WORD_INTERVAL_MS,
    (MAX_REVEAL_DURATION_MS - WORD_FADE_DURATION_MS) / (n - 1)
  )
  return {
    revealIntervalMs,
    // Clamp: (n - 1) * (7400 / (n - 1)) can round above the cap (Req 8.9).
    revealDurationMs: Math.min(
      MAX_REVEAL_DURATION_MS,
      (n - 1) * revealIntervalMs + WORD_FADE_DURATION_MS
    ),
  }
}

export interface SequenceTiming {
  glideMs: number
  dwellMs: number
  wordPauseMs: number
  hesitationMs: number
  totalMs: number
}

const SINGLE_STOP_ANSWERS = new Set(["YES", "NO", "GOODBYE"])

/** Requirements 8.5 to 8.17, pure. */
export function computeSequenceTiming(
  boardAnswer: string,
  options: { reducedMotion: boolean; hesitationMs: number }
): SequenceTiming {
  let letters: number
  let words: number
  if (SINGLE_STOP_ANSWERS.has(boardAnswer)) {
    letters = 1
    words = 1
  } else {
    const spaces = boardAnswer.split(" ").length - 1
    letters = boardAnswer.length - spaces
    words = spaces + 1
  }
  const pauses = words - 1

  if (options.reducedMotion) {
    return {
      glideMs: 0,
      dwellMs: REDUCED_DWELL_MS,
      wordPauseMs: REDUCED_DWELL_MS,
      hesitationMs: 0,
      totalMs: letters * REDUCED_DWELL_MS + pauses * REDUCED_DWELL_MS,
    }
  }

  let hesitationMs = Math.min(
    HESITATION_MAX_MS,
    Math.max(
      HESITATION_MIN_MS,
      Number.isNaN(options.hesitationMs) ? 0 : options.hesitationMs
    )
  )
  const nominal = letters * (GLIDE_MS + DWELL_MS) + pauses * WORD_PAUSE_MS

  let glideMs = GLIDE_MS
  let dwellMs = DWELL_MS
  let wordPauseMs = WORD_PAUSE_MS
  if (hesitationMs + nominal > BOARD_ANSWER_MAX_MS) {
    const s = (BOARD_ANSWER_MAX_MS - hesitationMs) / nominal
    glideMs = Math.max(MIN_GLIDE_MS, Math.floor(GLIDE_MS * s))
    dwellMs = Math.max(MIN_DWELL_MS, Math.floor(DWELL_MS * s))
    wordPauseMs = Math.max(MIN_WORD_PAUSE_MS, Math.floor(WORD_PAUSE_MS * s))
  }

  const stepsMs = letters * (glideMs + dwellMs) + pauses * wordPauseMs
  // Out-of-range answers: shrink the hesitation toward 0 to fit (Req 8.14).
  hesitationMs = Math.max(
    0,
    Math.min(hesitationMs, BOARD_ANSWER_MAX_MS - stepsMs)
  )

  return {
    glideMs,
    dwellMs,
    wordPauseMs,
    hesitationMs,
    totalMs: hesitationMs + stepsMs,
  }
}
