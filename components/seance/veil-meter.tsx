import { cn } from "@/lib/utils"

const THIN_VEIL_MAX = 30

function normalize(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

type VeilMeterProps = {
  value: number
  className?: string
}

/**
 * Fog bar. The fill scales from the left (transform only, never width) and a
 * soft glowing edge rides its leading end, flickering like a candle. The
 * edge moves with a translate of its own wrapper, so only transform and
 * opacity animate.
 */
export function VeilMeter({ value, className }: VeilMeterProps) {
  const now = normalize(value)
  const thin = now <= THIN_VEIL_MAX
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground",
        thin && "veil-thin",
        className
      )}
      data-thin={thin ? "true" : undefined}
    >
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span id="veil-meter-label" className="text-muted-foreground">
          Veil
        </span>
        <span className="font-semibold tabular-nums">{now}</span>
      </div>
      <div
        role="meter"
        aria-labelledby="veil-meter-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={now}
        aria-valuetext={`Veil thickness ${now} of 100`}
        className="relative h-3 w-full rounded-full bg-veil"
      >
        <div
          className={cn(
            "veil-meter-bar absolute inset-0 origin-left rounded-full bg-linear-to-r transition-transform duration-700 ease-out motion-reduce:transition-none",
            thin
              ? "from-destructive/40 to-destructive shadow-[0_0_14px_var(--destructive)]"
              : "from-primary via-glow/50 to-glow shadow-[0_0_14px_var(--glow)]"
          )}
          style={{ transform: `scaleX(${now / 100})` }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        >
          <div className="animate-fog absolute -inset-x-1/4 inset-y-0 bg-[radial-gradient(closest-side,var(--foreground),transparent)] opacity-10 motion-reduce:animate-none" />
        </div>
        <div
          aria-hidden="true"
          className="veil-meter-bar pointer-events-none absolute inset-0 transition-transform duration-700 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(${now}%)` }}
        >
          <div
            className={cn(
              "animate-flicker absolute inset-y-0 left-0 w-5 -translate-x-1/2 rounded-full blur-[3px] motion-reduce:animate-none",
              thin ? "bg-destructive" : "bg-glow"
            )}
          />
        </div>
      </div>
    </div>
  )
}
