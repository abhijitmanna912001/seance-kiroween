import Link from "next/link"
import { GhostIcon } from "@phosphor-icons/react/dist/ssr"
import { buttonVariants } from "@/components/ui/button"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"

export default function NotFound() {
  return (
    <>
      <VeilAtmosphere />
      <main className="relative z-10 flex min-h-dvh w-full items-center justify-center p-6">
        <div className="flex max-w-xl flex-col items-center gap-6 text-center">
          <GhostIcon
            aria-hidden="true"
            weight="duotone"
            className="animate-drift size-16 text-glow motion-reduce:animate-none"
          />
          <h1 className="animate-breathe font-heading text-5xl font-semibold [text-shadow:0_0_24px_var(--glow),0_0_64px_var(--glow)] motion-reduce:animate-none md:text-7xl">
            Lost beyond the veil
          </h1>
          <p className="text-muted-foreground md:text-lg">
            Nothing answers at this address. The spirits have never walked here.
          </p>
          <Link href="/" className={buttonVariants({ size: "lg" })}>
            Return to the veil
          </Link>
        </div>
      </main>
    </>
  )
}
