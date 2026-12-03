import type { ReactNode } from "react"

type SeanceLayoutProps = {
  /** Board, veil meter and question form. */
  main: ReactNode
  /** The Spirit Log. */
  log: ReactNode
}

/**
 * Shared by the live page and its skeleton so they occupy the same space.
 * One column below lg. From lg the board column sits on the left and the log
 * on the right, as a panel that stays in view and scrolls on its own.
 */
export function SeanceLayout({ main, log }: SeanceLayoutProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-10">
      <div className="flex min-w-0 flex-col gap-5">{main}</div>
      <section
        aria-label="Spirit log"
        tabIndex={0}
        className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:min-h-[28rem] lg:overflow-y-auto lg:rounded-xl lg:border lg:border-border lg:bg-card/40 lg:p-5 lg:backdrop-blur-sm"
      >
        {log}
      </section>
    </div>
  )
}
