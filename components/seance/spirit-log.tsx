import { cookies } from "next/headers"

import { SpiritLogList } from "@/components/seance/spirit-log-list"
import { SpiritLogShell } from "@/components/seance/spirit-log-shell"
import { SESSION_COOKIE_NAME } from "@/lib/session/cookie"
import { sessionStore } from "@/lib/session/store"
import { getSpirit } from "@/lib/spirits/cached-catalog"

/**
 * Recorded Exchanges, newest first. Always render inside its own <Suspense>
 * boundary: it reads the request cookie and the in-memory store. The cookie is
 * only read here, never set or deleted.
 */
export async function SpiritLog() {
  const cookieStore = await cookies()
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const session = sessionId ? sessionStore.get(sessionId) : undefined
  const exchanges = session?.exchanges ?? []
  const spirit = session ? await getSpirit(session.spiritId) : undefined
  const newestFirst = [...exchanges].reverse()

  return (
    <SpiritLogShell
      recordedIds={newestFirst.map((exchange) => exchange.id)}
      recordedCount={newestFirst.length}
    >
      <SpiritLogList
        exchanges={exchanges}
        spiritName={spirit?.name ?? "The spirit"}
      />
    </SpiritLogShell>
  )
}
