export type AnswerCategory = "warning" | "place" | "time" | "person" | "generic"

type SpiritAnswerLists = Readonly<Record<AnswerCategory, readonly string[]>>

/**
 * Word_Answer catalog, keyed by spirit id and Answer_Category. Every entry is
 * uppercase A-Z with single spaces, one or two words, at most 12 characters.
 */
export const ANSWER_LISTS: Readonly<Record<string, SpiritAnswerLists>> = {
  morwenna: {
    warning: ["BEWARE", "THE TIDE", "TURN BACK", "DROWNING", "STAY ASHORE"],
    place: ["THE DEEP", "THE SHORE", "THE SEA", "SEA CAVE", "THE WRECK"],
    time: ["LOW TIDE", "NOT YET", "HIGH TIDE", "MOONRISE", "SLACK WATER"],
    person: ["A FISHERMAN", "THE DROWNED", "A SAILOR", "THE MOON", "A SIREN"],
    generic: ["SALT", "THE WATER", "HUSH", "TIDE KNOWS", "FOAM"],
  },
  ambrose: {
    warning: [
      "REGRETTABLY",
      "THE GRAVE",
      "MIND STAIRS",
      "LEAVE NOW",
      "BE WARNED",
    ],
    place: ["THE PARLOUR", "THE CRYPT", "THE CHAPEL", "THE HEARSE", "A COFFIN"],
    time: ["IN TIME", "AT MIDNIGHT", "AFTER DUSK", "SOON ENOUGH", "TOO LATE"],
    person: [
      "A STRANGER",
      "THE WIDOW",
      "A MOURNER",
      "THE CLIENT",
      "A GENTLEMAN",
    ],
    generic: ["INDEED", "QUITE SO", "PERHAPS", "MOST PROPER", "ALAS"],
  },
  lucinda: {
    warning: ["WATCH OUT", "RUN HONEY", "SMOKE", "GET OUT", "FIRE"],
    place: ["BACKSTAGE", "THE STAGE", "THE CLUB", "THE BALCONY", "THE BAR"],
    time: ["TOO SOON", "ENCORE", "LAST CALL", "AFTER NINE", "MIDNIGHT"],
    person: [
      "THE BAND",
      "A SINGER",
      "SWEET THING",
      "THE PIANIST",
      "SOME FELLA",
    ],
    generic: ["HONEY", "SUGAR", "DARLING", "HEE HEE", "SING IT"],
  },
}
