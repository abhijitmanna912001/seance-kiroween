import { cacheLife } from "next/cache"

import { SPIRITS, type Spirit } from "@/lib/spirits/catalog"

export async function getSpirits(): Promise<readonly Spirit[]> {
  "use cache"
  cacheLife("max")

  return SPIRITS
}

export async function getSpirit(spiritId: string): Promise<Spirit | undefined> {
  "use cache"
  cacheLife("max")

  return SPIRITS.find((spirit) => spirit.id === spiritId)
}
