import type {
  ReplyCategory,
  ReplyTemplate,
  Spirit,
} from "@/lib/spirits/catalog"

type KeywordCategory = Exclude<ReplyCategory, "generic">

// Checked in this order; the first matching category wins.
const KEYWORDS: Record<KeywordCategory, RegExp> = {
  love: /love|lover|heart|romance|romantic|crush|kiss|marry|marriage|sweetheart|affection|passion|adore/i,
  death:
    /death|dead|die|dying|died|grave|afterlife|funeral|buried|ghost|corpse|murder|kill/i,
  future:
    /future|tomorrow|fate|destiny|predict|prophecy|will i|will we|going to happen|next year|someday|foresee/i,
}

const CATEGORY_ORDER: readonly KeywordCategory[] = ["love", "death", "future"]

// FNV-1a 32-bit hash over UTF-16 code units. Stable across runs and platforms.
export function stableHash(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

export function matchCategory(question: string): ReplyCategory {
  for (const category of CATEGORY_ORDER) {
    if (KEYWORDS[category].test(question)) return category
  }
  return "generic"
}
/**
 * Picks a reply for the question's category. The template is chosen by the
 * session's exchange count, so consecutive exchanges in the same category
 * always differ (when it has two or more templates) and repeated questions
 * cycle through the category. A fixed per-spirit, per-category offset varies
 * where each cycle starts. Pure: same inputs, same template.
 */
export function selectReply(
  spirit: Spirit,
  question: string,
  exchangeCount: number
): ReplyTemplate {
  const category = matchCategory(question)
  let subset = spirit.script.filter((t) => t.category === category)
  if (subset.length === 0) {
    subset = spirit.script.filter((t) => t.category === "generic")
  }
  if (subset.length === 0) {
    subset = spirit.script
  }
  const offset = stableHash(`${spirit.id}:${category}`)
  const count = Math.max(0, Math.trunc(exchangeCount) || 0)
  return subset[(offset + count) % subset.length]
}
export function computeVeilThickness(exchangeCount: number): number {
  return Math.max(0, 100 - exchangeCount * 10)
}
