import { Suspense } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { SeanceSession } from "@/components/seance/seance-session"
import { SeanceSkeleton } from "@/components/seance/seance-skeleton"

export const metadata: Metadata = {
  title: "Séance",
}

export default function SeancePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-3xl">The Séance</h1>
        <Link
          href="/"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Back to the veil
        </Link>
      </header>
      <Suspense fallback={<SeanceSkeleton />}>
        <SeanceSession />
      </Suspense>
    </main>
  )
}
