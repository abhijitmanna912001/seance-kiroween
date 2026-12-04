import { Suspense } from "react"
import type { Metadata } from "next"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"
import { SeanceHeader } from "@/components/seance/seance-header"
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
        {/* The header is part of both the fallback and the live screen, with
            the same markup, so nothing shifts when the session resolves. The
            live screen adds the farewell line to it. */}
        <Suspense
          fallback={
            <>
              <SeanceHeader />
              <SeanceSkeleton />
            </>
          }
        >
          <SeanceSession />
        </Suspense>
      </main>
    </>
  )
}
