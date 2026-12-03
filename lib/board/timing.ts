import { REVEAL_DELAY_MS } from "@/lib/stream/pacing"

/**
 * Every board timing derives from REVEAL_DELAY_MS, the server's per-character
 * delay, so changing that one constant retimes the planchette, the glow and
 * the client reveal queue together. The floor keeps derived values usable when
 * tests set the delay to 0.
 */
const BEAT_MS = Math.max(REVEAL_DELAY_MS, 10)

/** Delay between two revealed characters on the client. */
export const BOARD_REVEAL_DELAY_MS = REVEAL_DELAY_MS
/** Spring duration for one planchette move. Short, so it chases the text. */
export const PLANCHETTE_GLIDE_MS = BEAT_MS * 6
/** The letter lights up as the planchette arrives. */
export const LETTER_GLOW_DELAY_MS = PLANCHETTE_GLIDE_MS * 0.6
export const LETTER_GLOW_MS = BEAT_MS * 14
/** Idle time after the last letter before the planchette returns to rest. */
export const REST_AFTER_MS = BEAT_MS * 40
/** How long the planchette lingers on GOODBYE before drifting away. */
export const GOODBYE_HOLD_MS = BEAT_MS * 30
export const DRIFT_OFF_MS = 3000
export const BOARD_FADE_MS = 3000
