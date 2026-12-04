import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr"

import { SoundToggle } from "@/components/sound/sound-toggle"

type SeanceHeaderProps = {
  /** Sits next to the back link. Only the live screen fills it. */
  status?: ReactNode
}

/**
 * Back link, sound toggle and title. Shared by the Suspense fallback and the
 * live screen, so the two have the same markup and nothing shifts when the
 * session resolves. The live screen passes the farewell line as `status`,
 * because that needs the client context that only exists below the session.
 */
export function SeanceHeader({ status }: SeanceHeaderProps) {
  return (
    <header className="flex flex-col items-start gap-4">
      <div className="flex w-full items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <Link
            href="/"
            className="inline-flex min-w-0 items-center gap-2 rounded-4xl border border-border bg-card/60 px-3.5 py-1.5 text-sm text-muted-foreground backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground motion-reduce:transition-none"
          >
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            Choose another spirit
          </Link>
          {status}
        </div>
        <SoundToggle />
      </div>
      <h1 className="animate-breathe font-heading text-3xl [text-shadow:0_0_24px_var(--glow)] motion-reduce:animate-none lg:text-4xl">
        The Séance
      </h1>
    </header>
  )
}
