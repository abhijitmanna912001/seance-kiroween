"use client"

import { useSeanceStream } from "@/components/seance/seance-stream-context"
import { NewSeanceButton } from "@/components/seance/new-seance-button"
import { VeilMeter } from "@/components/seance/veil-meter"

/** VeilMeter bound to the live veil thickness. */
export function ConnectedVeilMeter() {
  const { veilThickness } = useSeanceStream()
  return <VeilMeter value={veilThickness} />
}

/**
 * The Final_Message counts as fully displayed when the session is closed (the
 * stream finished) or when it was loaded complete on reload.
 */
export function ConnectedNewSeanceButton() {
  const { sessionStatus, initial } = useSeanceStream()
  const finalMessageComplete =
    sessionStatus === "closed" || initial.finalMessage !== null
  return (
    <NewSeanceButton
      sessionStatus={sessionStatus}
      finalMessageComplete={finalMessageComplete}
    />
  )
}
