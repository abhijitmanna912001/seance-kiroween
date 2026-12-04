import { Suspense } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr"
import { SoundToggle } from "@/components/sound/sound-toggle"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"
import { SeanceSession } from "@/components/seance/seance-session"
import { SeanceSkeleton } from "@/components/seance/seance-skeleton"

export const metadata: Metadata = {
  title: "The Spirit Board",
  description: "Speak to the spirit through the board before the veil closes.",
}

export default function SeancePage() {
  return (
    <>
      <VeilAtmosphere vignette={false} />
      <main className="relative z-10 mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 overflow-x-clip px-4 py-6 sm:py-8 lg:max-w-[88rem] lg:px-10 2xl:max-w-[100rem]">
        <header className="flex flex-col items-start gap-4">
          <div className="flex w-full items-center justify-between gap-3">
            <Link
              href="/"
              className="inline-flex min-w-0 items-center gap-2 rounded-4xl border border-border bg-card/60 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground motion-reduce:transition-none"
            >
              <ArrowLeftIcon aria-hidden="true" className="size-4" />
              Choose another spirit
            </Link>
            <SoundToggle />
          </div>
          <h1 className="animate-breathe font-heading text-3xl [text-shadow:0_0_24px_var(--glow)] motion-reduce:animate-none lg:text-4xl">
            The Séance
          </h1>
        </header>
        <Suspense fallback={<SeanceSkeleton />}>
          <SeanceSession />
        </Suspense>
      </main>
    </>
  )
}
