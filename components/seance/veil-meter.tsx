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

export function VeilMeter({ value, className }: VeilMeterProps) {
  const now = normalize(value)
  const thin = now <= THIN_VEIL_MAX

  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-card-foreground",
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
        className="h-2 w-full overflow-hidden rounded-full bg-veil"
      >
        <div
          className={cn(
            "veil-meter-bar h-full origin-left rounded-full transition-transform duration-700 ease-out motion-reduce:transition-none",
            thin ? "bg-destructive" : "bg-primary"
          )}
          style={{ transform: `scaleX(${now / 100})` }}
        />
      </div>
    </div>
  )
}
