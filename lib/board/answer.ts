import { ANSWER_LISTS, type AnswerCategory } from "@/lib/board/answer-lists"
import { stableHash } from "@/lib/spirits/engine"

export type { AnswerCategory }

/** Prefix of the "board spelled" label shown in the log and live region. */
export const BOARD_SPELLED_PREFIX = "The board spelled: "

export interface AnswerSelectorInput {
  spiritId: string
  question: string
  exchangeCount: number
  sessionStatus: "open" | "closing" | "closed"
  /** The boardAnswer of the most recent stored Exchange, if any. */
  previousBoardAnswer: string | null
  /** True once this exchange brings the veil to 0. */
  isClosingExchange: boolean
}

const AUXILIARY_WORDS: ReadonlySet<string> = new Set([
  "will",
  "is",
  "are",
  "am",
  "do",
  "does",
  "did",
  "can",
  "could",
  "should",
  "would",
  "has",
  "have",
  "was",
  "were",
])

/**
 * `normalizeQuestion` deletes apostrophes, so "can't" becomes "cant". These
 * are the apostrophe-less contractions of the auxiliaries above, so they keep
 * counting as yes/no questions after normalization.
 */
const CONTRACTED_AUXILIARY_WORDS: ReadonlySet<string> = new Set([
  "wont",
  "isnt",
  "arent",
  "dont",
  "doesnt",
  "didnt",
  "cant",
  "couldnt",
  "shouldnt",
  "wouldnt",
  "hasnt",
  "havent",
  "wasnt",
  "werent",
])

// Both patterns are anchored and use a single character class with one
// quantifier, so they run in linear time on any input.
const LEADING_NON_WORD = /^[^\p{L}\p{M}\p{N}]+/u
const FIRST_WORD = /^[\p{L}\p{M}\p{N}]+/u

/**
 * True when the first word (after leading whitespace and punctuation) is one
 * of the auxiliary verbs. Whole-word and Unicode-aware. Never throws.
 */
export function isYesNoQuestion(question: string): boolean {
  if (typeof question !== "string") return false
  const rest = question.replace(LEADING_NON_WORD, "")
  const match = FIRST_WORD.exec(rest)
  if (!match) return false
  return AUXILIARY_WORDS.has(match[0].toLowerCase())
}

/** Trim, lowercase, strip punctuation and symbols, collapse whitespace. */
export function normalizeQuestion(question: string): string {
  return question
    .trim()
    .toLowerCase()
    .replace(/[\p{P}\p{S}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
}

/** Yes/no detection on a Normalized_Question, including contractions. */
function isNormalizedYesNo(normalized: string): boolean {
  if (isYesNoQuestion(normalized)) return true
  const first = FIRST_WORD.exec(normalized)
  return first !== null && CONTRACTED_AUXILIARY_WORDS.has(first[0])
}

type KeywordCategory = Exclude<AnswerCategory, "generic">

// Checked in this order; the first matching category wins.
const CATEGORY_PATTERNS: readonly (readonly [KeywordCategory, RegExp])[] = [
  [
    "warning",
    /\b(?:danger|dangerous|warn|warning|careful|afraid|safe|fear)\b/i,
  ],
  ["place", /\b(?:where|wheres|place|house|room|here|home)\b/i],
  ["time", /\b(?:when|time|soon|late|hour|tonight)\b/i],
  ["person", /\b(?:who|whos|person|someone|name)\b/i],
]

export function matchAnswerCategory(question: string): AnswerCategory {
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (pattern.test(question)) return category
  }
  return "generic"
}

export function selectBoardAnswer(input: AnswerSelectorInput): string {
  if (input.isClosingExchange) return "GOODBYE"

  const normalized = normalizeQuestion(input.question)
  const hash = stableHash(
    `${input.spiritId}\u0000${normalized}\u0000${input.exchangeCount}`
  )

  // The answer depends on the normalized question only (Property 3).
  if (isNormalizedYesNo(normalized)) {
    return hash % 2 === 0 ? "YES" : "NO"
  }

  const lists = Object.hasOwn(ANSWER_LISTS, input.spiritId)
    ? ANSWER_LISTS[input.spiritId]
    : ANSWER_LISTS.morwenna
  const list = lists[matchAnswerCategory(normalized)]
  let index = hash % list.length
  // YES, NO and GOODBYE never equal a list entry, so they are exempt naturally.
  if (list[index] === input.previousBoardAnswer) {
    index = (index + 1) % list.length
  }
  return list[index]
}

const WORD_ANSWER = /^[A-Z]+(?: [A-Z]+)?$/

/** True for YES, NO, GOODBYE or a well-formed Word_Answer (<= 12 chars). */
export function isValidBoardAnswer(value: unknown): value is string {
  if (typeof value !== "string") return false
  if (value === "YES" || value === "NO" || value === "GOODBYE") return true
  return value.length <= 12 && WORD_ANSWER.test(value)
}
