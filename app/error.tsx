"use client"

import Link from "next/link"
import { WarningCircleIcon } from "@phosphor-icons/react"
import { Button, buttonVariants } from "@/components/ui/button"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <>
      <VeilAtmosphere />
      <main className="relative z-10 flex min-h-dvh w-full items-center justify-center p-6">
        <div
          role="alert"
          className="flex max-w-xl flex-col items-center gap-6 text-center"
        >
          <WarningCircleIcon
            aria-hidden="true"
            weight="duotone"
            className="animate-drift size-16 text-destructive motion-reduce:animate-none"
          />
          <h1 className="font-heading text-4xl font-semibold [text-shadow:0_0_24px_var(--glow)] md:text-6xl">
            The veil has torn
          </h1>
          <p className="text-muted-foreground md:text-lg">
            Something went wrong on this side. You can try again, or return to
            the veil and summon a spirit anew.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" onClick={() => reset()}>
              Try again
            </Button>
            <Link
              href="/"
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Return to the veil
            </Link>
          </div>
        </div>
      </main>
    </>
  )
}
