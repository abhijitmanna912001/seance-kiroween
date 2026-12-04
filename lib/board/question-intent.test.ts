// Feature: spirit-voices, Group 4. **Validates: Requirements 19.1-19.5**
import { describe, expect, it } from "vitest"
import { normalizeQuestion } from "@/lib/board/answer"
import {
  hasDarkWord,
  hasDeathTopic,
  hasHumanWord,
  hasKindWord,
  isNatureQuestion,
  isWantQuestion,
  questionIntent,
  tokens,
} from "@/lib/board/question-intent"

const n = normalizeQuestion

describe("hasDeathTopic", () => {
  it.each([
    "kill me",
    "who killed you",
    "she is killing",
    "the killer",
    "will i die",
    "he dies",
    "you died",
    "am i dying",
    "is that death",
    "are you dead",
    "were you slain",
    "it hurts",
    "does it harm",
    "who murdered you",
    "a murderer",
    "did you drown",
    "you drowned",
    "drowning now",
    "will you end me",
  ])("%s is a death topic", (text) => {
    expect(hasDeathTopic(n(text))).toBe(true)
  })

  it.each([
    "a skill",
    "my diet",
    "the deadline",
    "a killjoy",
    "deader than this",
    "what is your name",
    "i will end it",
    "end",
    "me end",
    "",
  ])("%s is not a death topic", (text) => {
    expect(hasDeathTopic(n(text))).toBe(false)
  })
})

describe("questionIntent", () => {
  it.each([
    ["who killed you", "who"],
    ["to whom do you speak", "who"],
    ["whos there", "who"],
    ["why me", "why"],
    ["y me", "why"],
    ["how did you die", "how"],
    ["when will i die", "when"],
    ["whens the end", "when"],
    ["wheres the grave", "where"],
    ["where did you die", "where"],
    ["what do you want", "what"],
    ["wat do u want", "what"],
    ["which of us", "what"],
    ["how long until i die", "when"],
    ["how soon", "when"],
    ["how often", "when"],
    ["how many days", "when"],
    ["how much time", "when"],
    ["how far", "how"],
    ["kill me", "none"],
    ["", "none"],
    ["who killed you and why", "who"],
    ["tell me why you died", "why"],
  ] as const)("%s is %s", (text, intent) => {
    expect(questionIntent(n(text))).toBe(intent)
  })
})

describe("word sets", () => {
  it("dark, kind and human words are whole tokens", () => {
    expect(hasDarkWord(n("are you evil"))).toBe(true)
    expect(hasDarkWord(n("is there a devil"))).toBe(true)
    expect(hasDarkWord(n("you ghosts"))).toBe(true)
    expect(hasDarkWord(n("are you dead"))).toBe(true)
    expect(hasDarkWord(n("is it devilish"))).toBe(false)
    expect(hasKindWord(n("is it safe"))).toBe(true)
    expect(hasKindWord(n("are you a friend"))).toBe(true)
    expect(hasKindWord(n("is it unsafe"))).toBe(false)
    expect(hasHumanWord(n("are you human"))).toBe(true)
    expect(hasHumanWord(n("are you a ghost"))).toBe(false)
  })

  it("want and nature questions", () => {
    expect(isWantQuestion(n("what do you want"))).toBe(true)
    expect(isWantQuestion(n("what do u need"))).toBe(true)
    expect(isWantQuestion(n("do you want me"))).toBe(false)
    expect(isNatureQuestion(n("what are you"))).toBe(true)
    expect(isNatureQuestion(n("what are you really"))).toBe(true)
    expect(isNatureQuestion(n("what are you doing"))).toBe(false)
    expect(isNatureQuestion(n("are you human"))).toBe(true)
    expect(isNatureQuestion(n("are you a real person"))).toBe(true)
    expect(isNatureQuestion(n("are you here"))).toBe(false)
    expect(isNatureQuestion(n("what is your nature"))).toBe(true)
    expect(isNatureQuestion("")).toBe(false)
  })

  it("tokens of the empty string is empty", () => {
    expect(tokens("")).toEqual([])
    expect(tokens("a b")).toEqual(["a", "b"])
  })
})
