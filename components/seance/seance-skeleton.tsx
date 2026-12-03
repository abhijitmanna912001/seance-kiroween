import { ApparitionFallback } from "@/components/seance/apparition-fallback"

/**
 * Static fallback for the outer Suspense boundary. It holds no
 * Session-dependent data and no live controls.
 */
export function SeanceSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-10">
      <div className="flex flex-col gap-6">
        <section
          aria-label="Spirit board"
          aria-busy="true"
          className="flex flex-col gap-4 rounded-xl border border-border bg-card/80 p-3 shadow-lg sm:p-5"
        >
          <div className="animate-pulse-glow aspect-[100/68] rounded-xl bg-muted/50 motion-reduce:animate-none" />
          <div className="animate-pulse-glow min-h-24 space-y-3 motion-reduce:animate-none">
            <div className="h-4 w-2/3 rounded-full bg-muted" />
            <div className="h-4 w-1/2 rounded-full bg-muted" />
          </div>
        </section>
        <div
          aria-hidden="true"
          className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
        >
          <div className="h-4 w-12 rounded-full bg-muted" />
          <div className="h-2 w-full rounded-full bg-veil" />
        </div>
        <form
          aria-label="Ask the spirit"
          aria-busy="true"
          className="flex items-center gap-2"
        >
          <input
            type="text"
            disabled
            aria-label="Your question for the spirit"
            placeholder="Ask the spirit a question…"
            className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm opacity-50"
          />
          <button
            type="submit"
            disabled
            className="h-9 rounded-lg bg-primary px-4 text-sm text-primary-foreground opacity-50"
          >
            Ask
          </button>
        </form>
      </div>
      <section aria-label="Spirit log" className="flex flex-col gap-3">
        <ApparitionFallback />
      </section>
    </div>
  )
}
