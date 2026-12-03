export type ReplyCategory = "love" | "death" | "future" | "generic"

export type ReplyTemplate = {
  id: string
  text: string
  category?: ReplyCategory
}

export type SpiritAccent = "primary" | "chart-3" | "destructive"
export type Spirit = {
  id: string
  name: string
  era: string
  personality: string
  /** Theme token name used for the spirit's hover glow. */
  accent?: SpiritAccent
  script: ReplyTemplate[]
  finalMessage: string
}

export const SPIRITS: readonly Spirit[] = [
  {
    id: "morwenna",
    accent: "primary",
    name: "Morwenna Ashgrove",
    era: "Cornwall, 1693",
    personality:
      "A drowned witch who speaks in tides and riddles. Patient, wry, and fond of the living who dare to call her.",
    script: [
      {
        id: "morwenna-love-1",
        category: "love",
        text: "The heart is a lantern left in a window, mortal. Someone walks the shore toward it still.",
      },
      {
        id: "morwenna-love-2",
        category: "love",
        text: "I loved a fisherman once. The sea loved him more. Take care whom you ask the water to keep.",
      },
      {
        id: "morwenna-death-1",
        category: "death",
        text: "Death is only the tide going out. I have waited long on the sand for it to return.",
      },
      {
        id: "morwenna-death-2",
        category: "death",
        text: "Cold? Yes. But it is quiet here, and the salt keeps no grudges.",
      },
      {
        id: "morwenna-future-1",
        category: "future",
        text: "I see a door that opens inward, and a candle that will not stay lit. Choose before the wax is gone.",
      },
      {
        id: "morwenna-future-2",
        category: "future",
        text: "The tide table of your days is written in foam. It says: soon, and then again.",
      },
      {
        id: "morwenna-generic-1",
        category: "generic",
        text: "You ask, and the water listens. Whether it answers is another matter.",
      },
      {
        id: "morwenna-generic-2",
        category: "generic",
        text: "Hush. The kelp is whispering your name, and it mispronounces it kindly.",
      },
      {
        id: "morwenna-generic-3",
        category: "generic",
        text: "Many have knocked on this veil. You are the first in years to knock politely.",
      },
    ],
    finalMessage:
      "The tide pulls me home, little candle-bearer. The veil is salt and mist now, and I go with it. Keep a light in your window, and do not follow the water.",
  },
  {
    id: "ambrose",
    accent: "destructive",
    name: "Ambrose Vane",
    era: "London, 1888",
    personality:
      "A gaunt gaslight-era undertaker. Formal, mournful, and unnervingly courteous about the grave.",
    script: [
      {
        id: "ambrose-love-1",
        category: "love",
        text: "Affection, madam or sir, is the only ledger I never learned to balance. I keep one pressed rose in my waistcoat.",
      },
      {
        id: "ambrose-love-2",
        category: "love",
        text: "I buried many lovers side by side. It is the one arrangement I never regretted.",
      },
      {
        id: "ambrose-death-1",
        category: "death",
        text: "Death is a courteous caller. It sends no card, but it is never late.",
      },
      {
        id: "ambrose-death-2",
        category: "death",
        text: "I measured thousands for their last coats. I assure you, the fit is always exact.",
      },
      {
        id: "ambrose-future-1",
        category: "future",
        text: "The fog parts for a moment. I perceive a carriage, a black ribbon, and a long, long street.",
      },
      {
        id: "ambrose-future-2",
        category: "future",
        text: "Your future is a drawn curtain. I shall not peek, though the draught is most informative.",
      },
      {
        id: "ambrose-generic-1",
        category: "generic",
        text: "A most proper question. Permit me to answer it from the wrong side of the glass.",
      },
      {
        id: "ambrose-generic-2",
        category: "generic",
        text: "The gas is low and the hour is late. Speak plainly, and I shall reply in kind.",
      },
      {
        id: "ambrose-generic-3",
        category: "generic",
        text: "I have kept your seat warm, though warmth is a thing I only recall by report.",
      },
    ],
    finalMessage:
      "The lamps gutter, and my hour is struck at last. It has been an honour to receive you. Mind the stairs on your way out of the dark, and do not look back at the door.",
  },
  {
    id: "lucinda",
    accent: "chart-3",
    name: "Lucinda Voss",
    era: "New Orleans, 1927",
    personality:
      "A jazz-age singer lost to a midnight fire. Playful, restless, and prone to laughing at the worst moments.",
    script: [
      {
        id: "lucinda-love-1",
        category: "love",
        text: "Oh, honey, love is a song with the last verse torn off. I still hum it in the dark.",
      },
      {
        id: "lucinda-love-2",
        category: "love",
        text: "He swore he would meet me after the last set. I am still on stage, waiting for the curtain.",
      },
      {
        id: "lucinda-death-1",
        category: "death",
        text: "Dying was the quietest note I ever hit. Nobody clapped, but the room sure went still.",
      },
      {
        id: "lucinda-death-2",
        category: "death",
        text: "Sugar, the afterlife is one long encore. Some nights the band forgets to leave.",
      },
      {
        id: "lucinda-future-1",
        category: "future",
        text: "I hear trumpets in your tomorrow, off-key and getting closer. Dress for a late night.",
      },
      {
        id: "lucinda-future-2",
        category: "future",
        text: "The cards are all smoke and sequins. But one of them is smiling at you.",
      },
      {
        id: "lucinda-generic-1",
        category: "generic",
        text: "Well, look who pulled back the velvet. Ask me anything, darling, but ask it sweet.",
      },
      {
        id: "lucinda-generic-2",
        category: "generic",
        text: "Hee. The ghosts in the rafters are laughing too. They like you.",
      },
      {
        id: "lucinda-generic-3",
        category: "generic",
        text: "Hold the note, hold it, there. That is what the dead call a good question.",
      },
    ],
    finalMessage:
      "That is the last set, darling, and the lights are going down. The band is packing up, and the smoke is clearing. Sing something for me when you leave, and keep it a little out of tune.",
  },
]

export function getSpiritById(id: string): Spirit | undefined {
  return SPIRITS.find((spirit) => spirit.id === id)
}
