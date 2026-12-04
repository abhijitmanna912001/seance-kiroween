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
      <div className="animate-drift absolute top-[8%] left-[6%] size-[50%] rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] opacity-10" />
      <div className="absolute right-[4%] bottom-[8%] size-[36%] rounded-full bg-[radial-gradient(closest-side,var(--ember),transparent)] opacity-6" />
      <div className="absolute top-[28%] left-1/2 size-[44%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--primary),transparent)] opacity-8" />
      {vignette ? (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,var(--background)_100%)]" />
      ) : null}
    </div>
  )
}
