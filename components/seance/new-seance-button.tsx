"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Ghost, WarningCircle } from "@phosphor-icons/react"

import { Button } from "@/components/ui/button"
import type { SessionStatus } from "@/lib/session/types"

interface NewSeanceButtonProps {
  sessionStatus: SessionStatus
  /** True once the Final_Message has been fully displayed. */
  finalMessageComplete: boolean
}

export function NewSeanceButton({
  sessionStatus,
  finalMessageComplete,
}: NewSeanceButtonProps) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (sessionStatus === "open" || !finalMessageComplete) return null

  async function beginNew() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "new" }),
      })
      if (!response.ok) throw new Error(`Request failed: ${response.status}`)
      router.push("/")
    } catch {
      setError("The veil stayed shut. Try again.")
      setPending(false)
    }
  }

  return (
    <div className="relative isolate z-10 -m-1 flex flex-col items-start gap-3 p-1">
      <Button type="button" onClick={() => void beginNew()} disabled={pending}>
        <Ghost aria-hidden="true" data-icon="inline-start" />
        Begin a new séance
      </Button>
      {error ? (
        <p
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <WarningCircle aria-hidden="true" className="size-4" />
          {error}
        </p>
      ) : null}
    </div>
  )
}
