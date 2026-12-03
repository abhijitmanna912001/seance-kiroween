import { SoundToggle } from "@/components/sound/sound-toggle"
import { VeilAtmosphere } from "@/components/veil-screen/veil-atmosphere"
import { SpiritPicker } from "@/components/veil-screen/spirit-picker"
import { getSpirits } from "@/lib/spirits/cached-catalog"

export default async function Page() {
  const spirits = await getSpirits()

  return (
    <>
      <VeilAtmosphere />
      <main className="relative z-10 flex min-h-dvh w-full items-center justify-center p-6 md:p-10">
        <div className="flex w-full max-w-5xl flex-col gap-10 lg:gap-14 xl:max-w-6xl 2xl:max-w-[90rem] 2xl:gap-20">
          <header className="relative flex flex-col items-center gap-4 text-center">
            <div className="absolute -top-2 right-0 sm:top-0">
              <SoundToggle />
            </div>
            <h1 className="animate-flicker font-heading text-[clamp(3.5rem,10vw,10rem)] leading-none font-semibold tracking-tight text-foreground [text-shadow:0_0_24px_var(--glow),0_0_64px_var(--glow)]">
              Séance
            </h1>
            <p
              id="spirit-picker-label"
              className="max-w-prose text-sm leading-relaxed text-muted-foreground md:text-base 2xl:text-xl"
            >
              The veil is thin tonight. Choose a spirit to summon.
            </p>
          </header>
          <SpiritPicker spirits={spirits} />
        </div>
      </main>
    </>
  )
}
