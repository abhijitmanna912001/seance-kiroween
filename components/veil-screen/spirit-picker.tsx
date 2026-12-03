"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Ghost, WarningCircle } from "@phosphor-icons/react"

import { useSound } from "@/components/sound/sound-provider"
import { cn } from "@/lib/utils"
import type { Spirit, SpiritAccent } from "@/lib/spirits/catalog"

const ACCENT_VARS: Record<SpiritAccent, string> = {
  primary: "[--spirit-accent:var(--primary)]",
  "chart-3": "[--spirit-accent:var(--chart-3)]",
  destructive: "[--spirit-accent:var(--destructive)]",
}
export function SpiritPicker({ spirits }: { spirits: readonly Spirit[] }) {
  const { bfcacheId } = useRouter()
  // Cache Components keeps the hidden route's state alive, so a Link
  // navigation back to / must start with a fresh picker. bfcacheId changes on
  // push/replace navigations, which remounts the inner component.
  return <SpiritPickerInner key={bfcacheId} spirits={spirits} />
}

function SpiritPickerInner({ spirits }: { spirits: readonly Spirit[] }) {
  const router = useRouter()
  const { notifyGesture } = useSound()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function summon(spiritId: string) {
    if (pendingId) return
    notifyGesture()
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
        className="grid gap-6 lg:grid-cols-3 2xl:gap-10"
      >
        {spirits.map((spirit) => {
          const selected = pendingId === spirit.id
          return (
            <label
              key={spirit.id}
              className={cn(
                "group relative flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-card/60 p-5 text-card-foreground backdrop-blur-md transition-transform duration-300 ease-out hover:-translate-y-1 hover:bg-card/80 has-focus-visible:-translate-y-1 has-focus-visible:ring-4 has-focus-visible:ring-ring/35 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:has-focus-visible:translate-y-0 lg:min-h-96 lg:gap-4 lg:p-6 2xl:min-h-[30rem] 2xl:gap-6 2xl:p-10",
                ACCENT_VARS[spirit.accent ?? "primary"],
                selected && "bg-card/80"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -inset-4 -z-10 bg-[radial-gradient(closest-side,var(--spirit-accent),transparent)] opacity-0 transition-opacity duration-300 group-hover:opacity-25 group-has-focus-visible:opacity-25 motion-reduce:transition-none",
                  selected && "opacity-30"
                )}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute inset-0 rounded-xl border border-(--spirit-accent) opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-has-focus-visible:opacity-100 motion-reduce:transition-none",
                  selected && "opacity-100"
                )}
              />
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
                  className={cn(
                    "size-5 2xl:size-7",
                    selected && "animate-pulse-glow"
                  )}
                />
                <span className="text-xs tracking-widest uppercase">
                  {spirit.era}
                </span>
              </span>
              <span className="font-heading text-2xl font-semibold lg:text-3xl 2xl:text-5xl">
                {spirit.name}
              </span>
              <span className="text-sm leading-relaxed text-muted-foreground lg:text-base 2xl:text-xl">
                {spirit.personality}
              </span>
              <span
                aria-hidden="true"
                className="mt-auto flex items-center gap-1.5 pt-2 text-xs tracking-widest text-glow uppercase opacity-70 transition-opacity duration-300 group-hover:opacity-100 group-has-focus-visible:opacity-100 motion-reduce:transition-none 2xl:text-sm"
              >
                Summon
                <ArrowRight className="size-3.5" />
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
