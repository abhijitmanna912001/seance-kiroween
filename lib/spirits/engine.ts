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
function stableHash(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function matchCategory(question: string): ReplyCategory {
  for (const category of CATEGORY_ORDER) {
    if (KEYWORDS[category].test(question)) return category
  }
  return "generic"
}

export function selectReply(spirit: Spirit, question: string): ReplyTemplate {
  const category = matchCategory(question)
  let subset = spirit.script.filter((t) => t.category === category)
  if (subset.length === 0) {
    subset = spirit.script.filter((t) => t.category === "generic")
  }
  if (subset.length === 0) {
    subset = spirit.script
  }
  return subset[stableHash(question) % subset.length]
}

export function computeVeilThickness(exchangeCount: number): number {
  return Math.max(0, 100 - exchangeCount * 10)
}
