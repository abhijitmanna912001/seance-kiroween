/**
 * Board geometry in a 100 x 72 coordinate space (the SVG viewBox). Pure data
 * and pure functions only, so the mapping can be property tested.
 */
export const BOARD_WIDTH = 100
export const BOARD_HEIGHT = 72

export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")
export const DIGITS = "0123456789".split("")
export const WORDS = ["YES", "NO", "GOODBYE"] as const

export type SlotKey = string
export type BoardSlot = { key: SlotKey; x: number; y: number }

export type BoardPosition =
  | { kind: "slot"; key: SlotKey; x: number; y: number }
  | { kind: "rest"; x: number; y: number }

/** Where the planchette waits between replies. */
export const REST_POSITION = { kind: "rest", x: 50, y: 43 } as const
/** Below the board edge. The board clips it, so it drifts out of sight. */
export const OFF_BOARD_POSITION = { x: 50, y: BOARD_HEIGHT + 22 } as const

const ARC_CENTER = { x: 50, y: 62 }

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function arc(
  keys: string[],
  radius: number,
  halfAngleDeg: number
): BoardSlot[] {
  const last = keys.length - 1
  return keys.map((key, index) => {
    const angle =
      ((-halfAngleDeg + (2 * halfAngleDeg * index) / last) * Math.PI) / 180
    return {
      key,
      x: round(ARC_CENTER.x + radius * Math.sin(angle)),
      y: round(ARC_CENTER.y - radius * Math.cos(angle)),
    }
  })
}

function row(keys: string[], y: number, x0: number, x1: number): BoardSlot[] {
  const last = keys.length - 1
  return keys.map((key, index) => ({
    key,
    x: round(x0 + ((x1 - x0) * index) / last),
    y,
  }))
}

export const BOARD_SLOTS: readonly BoardSlot[] = [
  ...arc(LETTERS.slice(0, 13), 42, 55),
  ...arc(LETTERS.slice(13), 32, 52),
  ...row(DIGITS, 54, 22, 78),
  { key: "YES", x: 15, y: 13 },
  { key: "NO", x: 85, y: 13 },
  { key: "GOODBYE", x: 50, y: 62.5 },
]

const SLOT_BY_KEY: ReadonlyMap<SlotKey, BoardSlot> = new Map(
  BOARD_SLOTS.map((slot) => [slot.key, slot])
)

export function slotForKey(key: SlotKey): BoardSlot | undefined {
  return SLOT_BY_KEY.get(key)
}

/**
 * Canonical lookup key: compatibility-decomposed, accents stripped, upper
 * cased and trimmed. "é" becomes "E", fullwidth "Ａ" becomes "A".
 */
function canonicalKey(input: string): string {
  return input.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().trim()
}

/**
 * Maps a character (or one of the words YES, NO, GOODBYE) to its place on the
 * board. Everything else, including spaces, punctuation, emoji, lone
 * surrogates and non-string values, maps to the rest position. Total: never
 * throws.
 */
export function letterToPosition(input: string): BoardPosition {
  if (typeof input !== "string") return REST_POSITION
  let key: string
  try {
    key = canonicalKey(input)
  } catch {
    return REST_POSITION
  }
  const slot = SLOT_BY_KEY.get(key)
  return slot ? { kind: "slot", ...slot } : REST_POSITION
}

/** SVG path for a faint guide line that follows one of the letter arcs. */
export function arcGuidePath(radius: number, halfAngleDeg: number): string {
  const rad = (halfAngleDeg * Math.PI) / 180
  const dx = round(radius * Math.sin(rad))
  const dy = round(radius * Math.cos(rad))
  const startX = round(ARC_CENTER.x - dx)
  const endX = round(ARC_CENTER.x + dx)
  const y = round(ARC_CENTER.y - dy)
  return `M ${startX} ${y} A ${radius} ${radius} 0 0 1 ${endX} ${y}`
}

export const ARC_GUIDES = [arcGuidePath(47, 58), arcGuidePath(37, 55)] as const
