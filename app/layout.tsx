import type { Metadata, Viewport } from "next"
import { Geist, JetBrains_Mono, Playfair_Display } from "next/font/google"

import "./globals.css"
import { SoundProvider } from "@/components/sound/sound-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@/lib/utils"

const playfairDisplayHeading = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-heading",
})

const fontSans = Geist({
  subsets: ["latin"],
  variable: "--font-sans",
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

const DESCRIPTION =
  "Summon a spirit, ask your questions, and watch the answers spell out across the board before the veil closes."

export const metadata: Metadata = {
  title: { default: "Séance", template: "%s · Séance" },
  description: DESCRIPTION,
  openGraph: {
    title: "Séance",
    description: DESCRIPTION,
    type: "website",
    siteName: "Séance",
  },
}

// Meta tags cannot read CSS variables. This is the dark --background token.
export const viewport: Viewport = {
  themeColor: "#0a0710",
  colorScheme: "dark",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "dark antialiased",
        fontSans.variable,
        "font-mono",
        jetbrainsMono.variable,
        playfairDisplayHeading.variable
      )}
    >
      <body>
        <ThemeProvider>
          <SoundProvider>{children}</SoundProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
