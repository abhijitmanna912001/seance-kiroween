"use client"

import { MoonIcon } from "@phosphor-icons/react"

import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { FAREWELL_TEXT, farewellVisible } from "@/lib/board/farewell"

/**
 * The plain "séance has ended" line next to the back link. Visible text only:
 * the same words are announced once through the board's live region, so this
 * element is deliberately not a live region and is not read twice.
 */
export function SeanceStatusLine() {
  const { sessionStatus, initial, goodbyeDone } = useSeanceStream()
  const visible = farewellVisible({
    sessionStatus,
    initialStatus: initial.status,
    goodbyeDone,
  })
  if (!visible) return null
  return (
    <p
      data-farewell
      className="flex animate-in items-center gap-2 text-sm text-muted-foreground duration-700 fade-in motion-reduce:animate-none"
    >
      <MoonIcon aria-hidden="true" className="size-4 shrink-0" />
      {FAREWELL_TEXT}
    </p>
  )
}
