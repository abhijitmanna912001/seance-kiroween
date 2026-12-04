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

/** Chat abbreviations and the words they stand for. Whole tokens only. */
const SLANG: ReadonlyMap<string, string> = new Map([
  ["u", "you"],
  ["ur", "your"],
  ["r", "are"],
  ["wat", "what"],
  ["y", "why"],
])

/**
 * Rewrites chat slang to full words, token by token. Expects text that is
 * already lowercase with single spaces (the output of the first steps of
 * `normalizeQuestion`). No output word is a key, so it is idempotent. Linear
 * time, never throws.
 */
export function normalizeSlang(text: string): string {
  if (text === "") return text
  return text
    .split(" ")
    .map((token) => SLANG.get(token) ?? token)
    .join(" ")
}

/**
 * Trim, lowercase, strip punctuation and symbols, collapse whitespace, then
 * rewrite chat slang. The slang step runs last, so apostrophes are already
 * gone: "what's ur name?" becomes "whats your name".
 */
export function normalizeQuestion(question: string): string {
  return normalizeSlang(
    question
      .trim()
      .toLowerCase()
      .replace(/[\p{P}\p{S}]/gu, "")
      .replace(/\s+/gu, " ")
      .trim()
  )
}

/** Yes/no detection on a Normalized_Question, including contractions. */
function isNormalizedYesNo(normalized: string): boolean {
  if (isYesNoQuestion(normalized)) return true
  const first = FIRST_WORD.exec(normalized)
  return first !== null && CONTRACTED_AUXILIARY_WORDS.has(first[0])
}

type KeywordCategory = Exclude<AnswerCategory, "generic">

// Checked in this order; the first matching category wins. The new categories
// come first, so "how will you kill me" is `harm`, not `how`. Patterns run on
// a Normalized_Question (lowercase, no punctuation) and match whole words.
// Every pattern is a plain alternation of literals under \b, so it runs in
// linear time on any input.
const CATEGORY_PATTERNS: readonly (readonly [KeywordCategory, RegExp])[] = [
  [
    "harm",
    /\b(?:kill|kills|killed|killing|die|dies|died|dying|death|dead|murder|murders|murdered|hurt|hurts|harm|harms|end me)\b/i,
  ],
  [
    "presence",
    /\b(?:is anyone there|are there any ghosts|is there a ghost|is there a spirit|are you here|do you believe in ghosts|anyone)\b/i,
  ],
  [
    "escape",
    /\b(?:leave|leaving|escape|escaping|let me go|quit|quitting|stop|stopping)\b/i,
  ],
  [
    "own-name",
    /\b(?:your name|who are you|name of (?:the )?(?:ghost|spirit))\b/i,
  ],
  ["why", /^why\b/i],
  ["how", /^how\b/i],
  ["stay", /\b(?:stay|staying)\b/i],
  [
    "warning",
    /\b(?:danger|dangerous|warn|warning|careful|afraid|safe|fear)\b/i,
  ],
  ["place", /\b(?:where|wheres|place|house|room|here|home)\b/i],
  ["time", /\b(?:when|time|soon|late|hour|tonight)\b/i],
  // "name" is not here: name questions are `own-name` above.
  ["person", /\b(?:who|whos|person|someone)\b/i],
]

export function matchAnswerCategory(question: string): AnswerCategory {
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (pattern.test(question)) return category
  }
  return "generic"
}

/**
 * Fixed answers for yes/no questions in these categories. Every other yes/no
 * question keeps the hash coin flip.
 */
const YES_NO_OVERRIDE: Readonly<Partial<Record<AnswerCategory, "YES" | "NO">>> =
  {
    presence: "YES",
    harm: "YES",
    escape: "NO",
  }

export function selectBoardAnswer(input: AnswerSelectorInput): string {
  if (input.isClosingExchange) return "GOODBYE"

  const normalized = normalizeQuestion(input.question)
  const hash = stableHash(
    `${input.spiritId}\u0000${normalized}\u0000${input.exchangeCount}`
  )

  const category = matchAnswerCategory(normalized)

  // The answer depends on the normalized question only (Property 3). A yes/no
  // question always gets YES or NO, never a list word.
  if (isNormalizedYesNo(normalized)) {
    return YES_NO_OVERRIDE[category] ?? (hash % 2 === 0 ? "YES" : "NO")
  }

  const lists = Object.hasOwn(ANSWER_LISTS, input.spiritId)
    ? ANSWER_LISTS[input.spiritId]
    : ANSWER_LISTS.morwenna
  const list = lists[category]
  let index = hash % list.length
  // YES, NO and GOODBYE never equal a list entry, so they are exempt naturally.
  // A one-entry list (`own-name`) has nowhere to go, so it may repeat.
  if (list.length > 1 && list[index] === input.previousBoardAnswer) {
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
