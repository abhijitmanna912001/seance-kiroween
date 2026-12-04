type VeilAtmosphereProps = {
  /**
   * Draw the static edge gradient. The Seance_Screen turns it off because it
   * has its own veil-driven vignette and must show exactly one.
   */
  vignette?: boolean
}

export function VeilAtmosphere({ vignette = true }: VeilAtmosphereProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div className="animate-drift absolute -top-1/4 -left-1/4 size-[80%] rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] opacity-25" />
      <div className="absolute -right-1/4 -bottom-1/4 size-[70%] rounded-full bg-[radial-gradient(closest-side,var(--chart-3),transparent)] opacity-15" />
      <div className="absolute top-1/3 left-1/2 size-[50%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--primary),transparent)] opacity-20" />
      {vignette ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,var(--background)_100%)]" />
      ) : null}
    </div>
  )
}
