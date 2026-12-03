"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Ghost, WarningCircle } from "@phosphor-icons/react"

import { cn } from "@/lib/utils"
import type { Spirit } from "@/lib/spirits/catalog"

export function SpiritPicker({ spirits }: { spirits: readonly Spirit[] }) {
  const { bfcacheId } = useRouter()
  // Cache Components keeps the hidden route's state alive, so a Link
  // navigation back to / must start with a fresh picker. bfcacheId changes on
  // push/replace navigations, which remounts the inner component.
  return <SpiritPickerInner key={bfcacheId} spirits={spirits} />
}

function SpiritPickerInner({ spirits }: { spirits: readonly Spirit[] }) {
  const router = useRouter()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function summon(spiritId: string) {
    if (pendingId) return
    setPendingId(spiritId)
    setError(null)
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spiritId }),
      })
      if (!response.ok) throw new Error(`Request failed: ${response.status}`)
      router.push("/seance")
    } catch {
      setError("The veil would not part. Choose a spirit and try again.")
      setPendingId(null)
    }
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div
        role="radiogroup"
        aria-labelledby="spirit-picker-label"
        className="grid gap-4 md:grid-cols-3"
      >
        {spirits.map((spirit) => {
          const selected = pendingId === spirit.id
          return (
            <label
              key={spirit.id}
              className={cn(
                "relative flex cursor-pointer flex-col gap-3 border border-border bg-card p-5 text-card-foreground transition-colors hover:bg-muted has-focus-visible:ring-4 has-focus-visible:ring-ring/35 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                selected && "border-glow bg-muted"
              )}
            >
              <input
                type="radio"
                name="spirit"
                value={spirit.id}
                checked={selected}
                onChange={() => void summon(spirit.id)}
                className="sr-only"
              />
              <span className="flex items-center gap-2 text-muted-foreground">
                <Ghost
                  aria-hidden="true"
                  className={cn("size-5", selected && "animate-pulse-glow")}
                />
                <span className="text-xs tracking-widest uppercase">
                  {spirit.era}
                </span>
              </span>
              <span className="font-heading text-xl font-semibold">
                {spirit.name}
              </span>
              <span className="text-sm leading-relaxed text-muted-foreground">
                {spirit.personality}
              </span>
            </label>
          )
        })}
      </div>
      <p role="status" aria-live="polite" className="min-h-6 text-sm">
        {error ? (
          <span className="flex items-center gap-2 text-destructive">
            <WarningCircle aria-hidden="true" className="size-4" />
            {error}
          </span>
        ) : pendingId ? (
          <span className="text-muted-foreground">Parting the veil…</span>
        ) : null}
      </p>
    </div>
  )
}
