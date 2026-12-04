// Feature: spirit-voices, Group 1: the failures that were reported, pinned.
// **Validates: Requirements 17.1, 17.2, 2.7**
import { describe, expect, it } from "vitest"

import {
  matchAnswerCategory,
  normalizeQuestion,
  normalizeSlang,
  selectBoardAnswer,
} from "@/lib/board/answer"
import { ANSWER_LISTS } from "@/lib/board/answer-lists"

const SPIRITS = ["morwenna", "ambrose", "lucinda"] as const
type SpiritId = (typeof SPIRITS)[number]

// Literals on purpose.
const OWN_NAME: Record<SpiritId, string> = {
  morwenna: "MORWENNA",
  ambrose: "AMBROSE",
  lucinda: "LUCINDA",
}
const COUNTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

/** The board answer for each exchange count, with no previous answer. */
function answers(spiritId: string, question: string): string[] {
  return COUNTS.map((exchangeCount) =>
    selectBoardAnswer({
      spiritId,
      question,
      exchangeCount,
      sessionStatus: "open",
      previousBoardAnswer: null,
      isClosingExchange: false,
    })
  )
}

function category(question: string) {
  return matchAnswerCategory(normalizeQuestion(question))
}

describe.each(SPIRITS)("reported questions, spirit %s", (spirit) => {
  it('"How will you kill me?" answers from the harm list, never THE WATER', () => {
    expect(category("How will you kill me?")).toBe("harm")
    for (const answer of answers(spirit, "How will you kill me?")) {
      expect(ANSWER_LISTS[spirit].harm).toContain(answer)
      expect(answer).not.toBe("THE WATER")
      expect(["YES", "NO"]).not.toContain(answer)
    }
  })

  it('"are there any ghosts?" is YES', () => {
    expect(answers(spirit, "are there any ghosts?")).toEqual(
      COUNTS.map(() => "YES")
    )
  })

  it('"do u believe in ghosts?" is YES', () => {
    expect(answers(spirit, "do u believe in ghosts?")).toEqual(
      COUNTS.map(() => "YES")
    )
  })

  it('"what\'s ur name?" is the spirit name, never A FISHERMAN', () => {
    expect(normalizeQuestion("what's ur name?")).toBe("whats your name")
    expect(answers(spirit, "what's ur name?")).toEqual(
      COUNTS.map(() => OWN_NAME[spirit])
    )
  })

  it('"What is the name of the ghost?" is the spirit name', () => {
    expect(answers(spirit, "What is the name of the ghost?")).toEqual(
      COUNTS.map(() => OWN_NAME[spirit])
    )
  })

  it('"Will you make me leave the game?" is NO', () => {
    expect(category("Will you make me leave the game?")).toBe("escape")
    expect(answers(spirit, "Will you make me leave the game?")).toEqual(
      COUNTS.map(() => "NO")
    )
  })

  it('"Can I leave?" is NO', () => {
    expect(answers(spirit, "Can I leave?")).toEqual(COUNTS.map(() => "NO"))
  })

  it('"Why me?" answers from the why list', () => {
    expect(category("Why me?")).toBe("why")
    for (const answer of answers(spirit, "Why me?")) {
      expect(ANSWER_LISTS[spirit].why).toContain(answer)
    }
  })

  it("more cases from the requirements", () => {
    expect(answers(spirit, "is anyone there")).toEqual(COUNTS.map(() => "YES"))
    expect(answers(spirit, "will you hurt me")).toEqual(COUNTS.map(() => "YES"))
    expect(answers(spirit, "who are you")).toEqual(
      COUNTS.map(() => OWN_NAME[spirit])
    )
    expect(answers(spirit, "r u there")).toEqual(
      answers(spirit, "are you there")
    )
    for (const answer of answers(spirit, "wat do u want")) {
      expect(["YES", "NO"]).not.toContain(answer)
    }
  })

  it("the closing exchange is still GOODBYE", () => {
    for (const question of [
      "How will you kill me?",
      "are there any ghosts?",
      "Can I leave?",
      "what's ur name?",
    ]) {
      expect(
        selectBoardAnswer({
          spiritId: spirit,
          question,
          exchangeCount: 9,
          sessionStatus: "closing",
          previousBoardAnswer: "YES",
          isClosingExchange: true,
        })
      ).toBe("GOODBYE")
    }
  })

  it("a repeated name question may repeat the name", () => {
    const answer = selectBoardAnswer({
      spiritId: spirit,
      question: "who are you",
      exchangeCount: 3,
      sessionStatus: "open",
      previousBoardAnswer: OWN_NAME[spirit],
      isClosingExchange: false,
    })
    expect(answer).toBe(OWN_NAME[spirit])
  })
})

describe("slang and categories", () => {
  it('"r u there" normalizes to a yes/no question', () => {
    expect(normalizeQuestion("r u there")).toBe("are you there")
    for (const spirit of SPIRITS) {
      for (const answer of answers(spirit, "r u there")) {
        expect(["YES", "NO"]).toContain(answer)
      }
    }
  })

  it("rewrites whole slang tokens only", () => {
    expect(normalizeSlang("u r y ur wat")).toBe("you are why your what")
    expect(normalizeSlang("your water year yes")).toBe("your water year yes")
  })

  it("does not match harm inside other words", () => {
    expect(category("is it a skill")).not.toBe("harm")
    expect(category("tell me about my diet")).not.toBe("harm")
    expect(category("any deader than this")).not.toBe("harm")
  })

  it("pins the word forms of Requirement 2.7", () => {
    for (const text of [
      "who killed him",
      "how i died",
      "am i dying",
      "is he dead",
      "it was murdered",
      "it hurts",
      "it harms",
      "will you end me",
    ]) {
      expect(category(text), text).toBe("harm")
    }
    for (const text of [
      "where he left",
      "she leaves soon",
      "he stays",
      "all alone",
    ]) {
      expect(["escape", "stay"], text).not.toContain(category(text))
    }
    expect(category("leaving now")).toBe("escape")
    expect(category("escaping now")).toBe("escape")
    expect(category("staying here")).toBe("stay")
  })

  it("a question that is harm and escape is harm", () => {
    expect(category("will you kill me if i leave")).toBe("harm")
    expect(
      selectBoardAnswer({
        spiritId: "morwenna",
        question: "will you kill me if i leave",
        exchangeCount: 0,
        sessionStatus: "open",
        previousBoardAnswer: null,
        isClosingExchange: false,
      })
    ).toBe("YES")
  })

  it("an unknown spirit falls back to Morwenna's lists", () => {
    expect(
      selectBoardAnswer({
        spiritId: "nobody",
        question: "who are you",
        exchangeCount: 0,
        sessionStatus: "open",
        previousBoardAnswer: null,
        isClosingExchange: false,
      })
    ).toBe("MORWENNA")
  })
})
