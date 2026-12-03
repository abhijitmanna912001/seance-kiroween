import { ScriptedSpiritProvider } from "@/lib/provider/scripted-provider"
import type { SpiritProvider } from "@/lib/provider/types"

export type { SessionContext, SpiritProvider } from "@/lib/provider/types"

/** The configured provider. Route Handlers depend only on the interface. */
export const spiritProvider: SpiritProvider = new ScriptedSpiritProvider()
