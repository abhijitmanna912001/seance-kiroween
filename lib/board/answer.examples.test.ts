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
  it('"How will you kill me?" answers from the death-how list, never harm or THE WATER', () => {
    expect(category("How will you kill me?")).toBe("death-how")
    for (const answer of answers(spirit, "How will you kill me?")) {
      expect(ANSWER_LISTS[spirit]["death-how"]).toContain(answer)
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
    for (const text of ["a skill", "my diet", "the deadline", "a killjoy"]) {
      expect(category(text), text).toBe("generic")
    }
  })

  it("pins the word forms of Requirement 2.7", () => {
    // Death topic: the list follows the question word (Requirement 20.1).
    const expected: Record<string, string> = {
      "who killed him": "death-who",
      "how i died": "death-how",
      "am i dying": "harm",
      "is he dead": "harm",
      "it was murdered": "harm",
      "it hurts": "harm",
      "it harms": "harm",
      "will you end me": "harm",
    }
    for (const [text, want] of Object.entries(expected)) {
      expect(category(text), text).toBe(want)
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

// Feature: spirit-voices, Group 4: answers by intent and topic.
// **Validates: Requirements 20, 21, 22, 24.1, 24.2**
// The expected lists are copied here as literals on purpose: a list that
// drifts from the design fails. Pinned answers are for exchange count 0 and no
// previous answer; reordering a list changes them.
const EXPECTED_LISTS: Record<SpiritId, Record<string, string[]>> = {
  morwenna: {
    "death-why": [
      "YOU DESERVE",
      "REVENGE",
      "YOUR BLOOD",
      "LIFE OWED",
      "OLD GRUDGE",
      "SALT DEBT",
      "HATE YOU",
      "NO MERCY",
    ],
    "death-who": [
      "THE VILLAGE",
      "THE PRIEST",
      "YOUR KIN",
      "SOMEONE NEAR",
      "I DID",
      "YOU DID",
      "CLOSE BY",
      "ASK YOURSELF",
    ],
    "death-how": [
      "BY WATER",
      "HELD UNDER",
      "SLOWLY",
      "LUNGS FULL",
      "COLD HANDS",
      "IN CHAINS",
      "SUNK DEEP",
      "NO AIR",
    ],
    "death-when": [
      "TONIGHT",
      "SOON",
      "NEXT TIDE",
      "MIDNIGHT",
      "BEFORE DAWN",
      "NOT LONG",
      "TIDE TURNS",
      "LONG AGO",
    ],
    "death-where": [
      "THE DEEP",
      "THE SHORE",
      "SEA CAVE",
      "UNDER WAVES",
      "THE CLIFF",
      "THE REEF",
      "BELOW YOU",
      "RIGHT HERE",
    ],
    want: [
      "YOU",
      "YOUR BREATH",
      "COMPANY",
      "A LIFE",
      "YOUR NAME",
      "FREEDOM",
      "REVENGE",
      "DROWN YOU",
    ],
    nature: [
      "THE DROWNED",
      "A WITCH",
      "THE TIDE",
      "NOT HUMAN",
      "SEA WRAITH",
      "YOUR FEAR",
      "NOTHING",
      "MANY VOICES",
    ],
    generic: [
      "SEEN YOU",
      "NOT ALONE",
      "YOU KNOW",
      "CLOSER",
      "I REMEMBER",
      "DONT LOOK",
      "ASK AGAIN",
      "COME CLOSER",
      "HEARD YOU",
      "LOOK DOWN",
      "BEHIND YOU",
      "TOO LATE",
      "YOU CALLED",
      "WE WAIT",
    ],
  },
  ambrose: {
    "death-why": [
      "YOU DESERVE",
      "YOUR SINS",
      "BLOOD DEBT",
      "REVENGE",
      "UNPAID",
      "WRONGED",
      "YOUR BLOOD",
      "UNPAID FEE",
    ],
    "death-who": [
      "THE HEIR",
      "THE WIDOW",
      "MY PARTNER",
      "A MOURNER",
      "SOMEONE NEAR",
      "I DID",
      "YOU DID",
      "ASK YOURSELF",
    ],
    "death-how": [
      "POISON",
      "SMOTHERED",
      "LAUDANUM",
      "THE BLADE",
      "THE STAIRS",
      "BURIED ALIVE",
      "COLD IRON",
      "SLOWLY",
    ],
    "death-when": [
      "MIDNIGHT",
      "SOON",
      "AT DAWN",
      "AFTER DUSK",
      "NOT LONG",
      "TONIGHT",
      "LAST RITES",
      "FOGGY DAWN",
    ],
    "death-where": [
      "THE CRYPT",
      "THE CELLAR",
      "A COFFIN",
      "THE PARLOUR",
      "THE MORGUE",
      "THE ATTIC",
      "BELOW YOU",
      "RIGHT HERE",
    ],
    want: [
      "YOUR SOUL",
      "A CLIENT",
      "YOUR BODY",
      "COMPANY",
      "YOUR NAME",
      "ONE MORE",
      "A FITTING",
      "YOU HERE",
    ],
    nature: [
      "THE DECEASED",
      "A MOURNER",
      "THE DEAD",
      "NOT HUMAN",
      "THE EMBALMER",
      "WHAT REMAINS",
      "A SHADE",
      "NOTHING",
    ],
    generic: [
      "SEEN YOU",
      "NOT ALONE",
      "YOU KNOW",
      "CLOSER",
      "I REMEMBER",
      "DONT LOOK",
      "ASK AGAIN",
      "DONT TURN",
      "YOUR TURN",
      "WE KNOW",
      "BE STILL",
      "TOO LATE",
      "YOUR SIZE",
      "BEHIND YOU",
    ],
  },
  lucinda: {
    "death-why": [
      "YOU DESERVE",
      "JEALOUSY",
      "REVENGE",
      "BETRAYAL",
      "YOUR BLOOD",
      "LOVE GONE",
      "HATE YOU",
      "SPITE",
    ],
    "death-who": [
      "A LOVER",
      "A GANGSTER",
      "JEALOUS EX",
      "SOME FELLA",
      "SOMEONE NEAR",
      "I DID",
      "YOU DID",
      "ASK YOURSELF",
    ],
    "death-how": [
      "FIRE",
      "SMOKE",
      "THE FLAMES",
      "BURNED",
      "LOCKED IN",
      "A BULLET",
      "POISON GIN",
      "ONE SPARK",
    ],
    "death-when": [
      "MIDNIGHT",
      "TONIGHT",
      "LAST CALL",
      "THREE AM",
      "SOON",
      "FINAL ACT",
      "CLOSING TIME",
      "AFTER NINE",
    ],
    "death-where": [
      "THE CLUB",
      "THE STAGE",
      "BACKSTAGE",
      "THE ALLEY",
      "THE BAR",
      "THE WINGS",
      "RIGHT HERE",
      "THE DOORWAY",
    ],
    want: [
      "AN AUDIENCE",
      "YOU",
      "YOUR VOICE",
      "A DUET",
      "YOUR NAME",
      "COMPANY",
      "AN ENCORE",
      "YOUR SOUL",
    ],
    nature: [
      "A SINGER",
      "A SHADOW",
      "NOT HUMAN",
      "THE FIRE",
      "A VOICE",
      "AN ECHO",
      "SMOKE",
      "NOTHING",
    ],
    generic: [
      "SEEN YOU",
      "NOT ALONE",
      "YOU KNOW",
      "CLOSER",
      "I REMEMBER",
      "DONT LOOK",
      "ASK AGAIN",
      "DONT LEAVE",
      "YOUR CUE",
      "HEARD YOU",
      "WATCH ME",
      "ITS TIME",
      "COME HERE",
      "BEHIND YOU",
    ],
  },
}
const PINNED: Record<
  string,
  { category: string; answers: Record<SpiritId, string> }
> = {
  "why do you want to kill me?": {
    category: "death-why",
    answers: {
      morwenna: "SALT DEBT",
      ambrose: "WRONGED",
      lucinda: "YOU DESERVE",
    },
  },
  "who killed you?": {
    category: "death-who",
    answers: {
      morwenna: "YOUR KIN",
      ambrose: "MY PARTNER",
      lucinda: "SOME FELLA",
    },
  },
  "how do you want to kill me?": {
    category: "death-how",
    answers: {
      morwenna: "HELD UNDER",
      ambrose: "SMOTHERED",
      lucinda: "LOCKED IN",
    },
  },
  "how did you die?": {
    category: "death-how",
    answers: { morwenna: "SLOWLY", ambrose: "LAUDANUM", lucinda: "SMOKE" },
  },
  "when will I die?": {
    category: "death-when",
    answers: { morwenna: "SOON", ambrose: "SOON", lucinda: "LAST CALL" },
  },
  "where did you die?": {
    category: "death-where",
    answers: {
      morwenna: "UNDER WAVES",
      ambrose: "THE PARLOUR",
      lucinda: "THE CLUB",
    },
  },
  "what do you want?": {
    category: "want",
    answers: {
      morwenna: "REVENGE",
      ambrose: "A FITTING",
      lucinda: "YOUR SOUL",
    },
  },
  "what are you?": {
    category: "nature",
    answers: { morwenna: "NOT HUMAN", ambrose: "NOT HUMAN", lucinda: "SMOKE" },
  },
  "are you evil?": {
    category: "generic",
    answers: { morwenna: "YES", ambrose: "YES", lucinda: "YES" },
  },
  "is it safe?": {
    category: "warning",
    answers: { morwenna: "NO", ambrose: "NO", lucinda: "NO" },
  },
}

const GROUP4_QUESTIONS = Object.keys(PINNED)

describe("Group 4 lists", () => {
  it.each(SPIRITS)("%s lists equal the approved design tables", (spirit) => {
    for (const [name, entries] of Object.entries(EXPECTED_LISTS[spirit])) {
      expect(
        ANSWER_LISTS[spirit][name as keyof (typeof ANSWER_LISTS)[string]],
        name
      ).toEqual(entries)
    }
  })
})

describe.each(SPIRITS)("Group 4 example questions, spirit %s", (spirit) => {
  it.each(GROUP4_QUESTIONS)("%s", (question) => {
    const { category: expected, answers: pinned } = PINNED[question]
    expect(category(question)).toBe(expected)
    expect(answers(spirit, question)[0]).toBe(pinned[spirit])
    if (expected === "generic" || expected === "warning") {
      // yes/no questions: YES or NO on every exchange.
      for (const answer of answers(spirit, question)) {
        expect(["YES", "NO"]).toContain(answer)
      }
      return
    }
    for (const answer of answers(spirit, question)) {
      expect(EXPECTED_LISTS[spirit][expected], answer).toContain(answer)
      expect(EXPECTED_LISTS[spirit].generic).not.toContain(answer)
    }
  })

  it("are you evil is YES and is it safe is NO on every exchange", () => {
    expect(answers(spirit, "are you evil?")).toEqual(COUNTS.map(() => "YES"))
    expect(answers(spirit, "is it safe?")).toEqual(COUNTS.map(() => "NO"))
  })

  it("the extra cases of Requirement 24.2", () => {
    expect(answers(spirit, "are you human?")).toEqual(COUNTS.map(() => "NO"))
    expect(answers(spirit, "are you alive?")).toEqual(COUNTS.map(() => "NO"))
    expect(answers(spirit, "are you a good demon?")).toEqual(
      COUNTS.map(() => "YES")
    )
    expect(answers(spirit, "do you love me?")).toEqual(COUNTS.map(() => "NO"))
    expect(answers(spirit, "did you drown?")).toEqual(COUNTS.map(() => "YES"))
    expect(answers(spirit, "were you slain?")).toEqual(COUNTS.map(() => "YES"))
    expect(answers(spirit, "who are you?")).toEqual(
      COUNTS.map(() => OWN_NAME[spirit])
    )
    for (const answer of answers(spirit, "how long until I die?")) {
      expect(EXPECTED_LISTS[spirit]["death-when"]).toContain(answer)
    }
    for (const answer of answers(spirit, "who killed you and why")) {
      expect(EXPECTED_LISTS[spirit]["death-who"]).toContain(answer)
    }
    for (const answer of answers(spirit, "what killed you?")) {
      expect(ANSWER_LISTS[spirit].harm).toContain(answer)
    }
    for (const answer of answers(spirit, "who is your killer?")) {
      expect(EXPECTED_LISTS[spirit]["death-who"]).toContain(answer)
    }
  })

  it("an unmatched question gets a menacing generic word", () => {
    for (const answer of answers(spirit, "tell me something")) {
      expect(EXPECTED_LISTS[spirit].generic).toContain(answer)
    }
  })

  it("the closing exchange is still GOODBYE for the new categories", () => {
    for (const question of GROUP4_QUESTIONS) {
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
})

describe("Group 4 categories", () => {
  it("skill, diet, deadline and killjoy are not death topics", () => {
    for (const text of [
      "a skill",
      "my diet",
      "the deadline",
      "a killjoy",
      "who has a skill",
    ]) {
      expect(["harm", "death-who", "death-why"], text).not.toContain(
        category(text)
      )
    }
  })

  it("who are you and what is your name stay own-name; what are you doing is not nature", () => {
    expect(category("who are you")).toBe("own-name")
    expect(category("what is your name")).toBe("own-name")
    expect(category("what are you doing")).not.toBe("nature")
    expect(category("what you are")).toBe("nature")
    expect(category("what exactly are you")).toBe("nature")
  })
})
