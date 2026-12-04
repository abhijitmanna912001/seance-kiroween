/**
 * Topic and intent detection on a Normalized_Question (lowercase, no
 * punctuation, single spaces, slang rewritten). Everything works on tokens and
 * Set lookups, so it runs in linear time on any input and never backtracks.
 */

export type QuestionIntent =
  "who" | "why" | "how" | "when" | "where" | "what" | "none"

/** Split on single spaces. The empty string has no tokens. */
export function tokens(normalized: string): string[] {
  return normalized === "" ? [] : normalized.split(" ")
}

/** Exact death tokens. `skill`, `diet`, `deadline` and `killjoy` are not here. */
const DEATH_TOKENS: ReadonlySet<string> = new Set([
  "kill",
  "kills",
  "killed",
  "killing",
  "killer",
  "killers",
  "die",
  "dies",
  "died",
  "dying",
  "death",
  "deaths",
  "dead",
  "slain",
  "hurt",
  "hurts",
  "harm",
  "harms",
])

/** Tokens that start with one of these count too (murdered, drowning). */
const DEATH_PREFIXES: readonly string[] = ["murder", "drown"]

/** True when the question is about death, killing, hurting or drowning. */
export function hasDeathTopic(normalized: string): boolean {
  const list = tokens(normalized)
  for (let i = 0; i < list.length; i++) {
    const token = list[i]
    if (DEATH_TOKENS.has(token)) return true
    if (DEATH_PREFIXES.some((prefix) => token.startsWith(prefix))) return true
    if (token === "end" && list[i + 1] === "me") return true
  }
  return false
}

const INTENT_BY_TOKEN: ReadonlyMap<string, QuestionIntent> = new Map([
  ["who", "who"],
  ["whom", "who"],
  ["whos", "who"],
  ["why", "why"],
  ["how", "how"],
  ["when", "when"],
  ["whens", "when"],
  ["where", "where"],
  ["wheres", "where"],
  ["what", "what"],
  ["whats", "what"],
  ["which", "what"],
])

/** "how long", "how soon" and similar ask about time. */
const HOW_AS_WHEN: ReadonlySet<string> = new Set([
  "long",
  "soon",
  "often",
  "many",
  "much",
])

/** The intent of the leftmost question word, or `none`. */
export function questionIntent(normalized: string): QuestionIntent {
  const list = tokens(normalized)
  for (let i = 0; i < list.length; i++) {
    const intent = INTENT_BY_TOKEN.get(list[i])
    if (intent === undefined) continue
    if (intent === "how" && HOW_AS_WHEN.has(list[i + 1] ?? "")) return "when"
    return intent
  }
  return "none"
}

const DARK_WORDS: ReadonlySet<string> = new Set([
  "evil",
  "demon",
  "devil",
  "hell",
  "hate",
  "hates",
  "dead",
  "ghost",
  "ghosts",
])

const KIND_WORDS: ReadonlySet<string> = new Set([
  "safe",
  "friend",
  "friends",
  "friendly",
  "kind",
  "good",
  "love",
  "loves",
])

const HUMAN_WORDS: ReadonlySet<string> = new Set([
  "human",
  "alive",
  "living",
  "real",
  "mortal",
  "person",
  "man",
  "woman",
])

const NATURE_WORDS: ReadonlySet<string> = new Set([
  "human",
  "alive",
  "living",
  "real",
  "mortal",
  "person",
  "man",
  "woman",
  "ghost",
  "spirit",
  "demon",
  "witch",
  "monster",
])

const WANT_WORDS: ReadonlySet<string> = new Set([
  "want",
  "wants",
  "need",
  "needs",
  "seek",
  "desire",
])

function hasAny(normalized: string, words: ReadonlySet<string>): boolean {
  return tokens(normalized).some((token) => words.has(token))
}

export function hasDarkWord(normalized: string): boolean {
  return hasAny(normalized, DARK_WORDS)
}

export function hasKindWord(normalized: string): boolean {
  return hasAny(normalized, KIND_WORDS)
}

export function hasHumanWord(normalized: string): boolean {
  return hasAny(normalized, HUMAN_WORDS)
}

/** "what do you want": intent `what` and a want token. */
export function isWantQuestion(normalized: string): boolean {
  return questionIntent(normalized) === "what" && hasAny(normalized, WANT_WORDS)
}

const NATURE_FILLERS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "really",
  "even",
  "actually",
])

const WHAT_ARE_YOU_TAIL: ReadonlySet<string> = new Set([
  "really",
  "exactly",
  "anyway",
  "actually",
])

/**
 * "what are you", "what exactly are you", "what you are", "what is your
 * nature", "are you human", "are you a ghost". Anchored at the start of the
 * question, so "what are you doing" is not a nature question.
 */
export function isNatureQuestion(normalized: string): boolean {
  const list = tokens(normalized)
  if (list.length === 0) return false
  if (list.includes("your") && list.includes("nature")) return true
  if (list[0] === "what") {
    let i = 1
    if (list[i] === "exactly" || list[i] === "even") i++
    if (list[i] === "are" && list[i + 1] === "you") {
      const tail = list[i + 2]
      return tail === undefined || WHAT_ARE_YOU_TAIL.has(tail)
    }
    return list[1] === "you" && list[2] === "are" && list.length === 3
  }
  if (list[0] === "are" && list[1] === "you") {
    let i = 2
    while (NATURE_FILLERS.has(list[i] ?? "")) i++
    return NATURE_WORDS.has(list[i] ?? "")
  }
  return false
}
