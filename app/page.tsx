import { SpiritPicker } from "@/components/veil-screen/spirit-picker"
import { getSpirits } from "@/lib/spirits/cached-catalog"

export default async function Page() {
  const spirits = await getSpirits()

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-5xl flex-col justify-center gap-8 p-6">
      <header className="flex flex-col gap-3">
        <h1 className="animate-flicker font-heading text-4xl font-semibold md:text-5xl">
          Séance
        </h1>
        <p
          id="spirit-picker-label"
          className="max-w-prose text-sm leading-relaxed text-muted-foreground"
        >
          The veil is thin tonight. Choose a spirit to summon.
        </p>
      </header>
      <SpiritPicker spirits={spirits} />
    </main>
  )
}
