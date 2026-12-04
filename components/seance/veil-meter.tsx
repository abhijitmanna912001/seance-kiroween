import type { CSSProperties } from "react"

import { veilToIntensity } from "@/lib/atmosphere/mapping"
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
 * edge is a narrow element moved by a translate in container width units
 * (1cqw), so its box never extends past the track and only transform and
 * opacity animate.
 */
export function VeilMeter({ value, className }: VeilMeterProps) {
  const now = normalize(value)
  const thin = now <= THIN_VEIL_MAX
  // 0% at a thick veil, 100% at veil 0. The bar and its edge mix from violet
  // toward the ember red by this much, so the red grows as the veil thins.
  const tint = Math.round(veilToIntensity(now) * 100)
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-card-foreground",
        thin && "veil-thin",
        className
      )}
      data-thin={thin ? "true" : undefined}
      style={{ "--meter-tint": `${tint}%` } as CSSProperties}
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
        className="@container relative h-3 w-full overflow-x-clip rounded-full bg-veil"
      >
        <div
          className={cn(
            "veil-meter-bar absolute inset-0 origin-left rounded-full bg-linear-to-r transition-transform duration-700 ease-out motion-reduce:transition-none",
            thin
              ? "from-ember/40 to-ember shadow-[0_0_14px_var(--ember)]"
              : "from-[color-mix(in_oklab,var(--primary),var(--ember)_var(--meter-tint))] to-[color-mix(in_oklab,var(--glow),var(--ember)_var(--meter-tint))] shadow-[0_0_14px_color-mix(in_oklab,var(--glow),var(--ember)_var(--meter-tint))]"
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
          className={cn(
            "veil-meter-bar animate-flicker pointer-events-none absolute inset-y-0 left-0 w-5 -translate-x-1/2 rounded-full blur-[3px] transition-transform duration-700 ease-out motion-reduce:animate-none motion-reduce:transition-none",
            thin
              ? "bg-ember"
              : "bg-[color-mix(in_oklab,var(--glow),var(--ember)_var(--meter-tint))]"
          )}
          style={{ transform: `translateX(calc(${now} * 1cqw))` }}
        />
      </div>
    </div>
  )
}
