import { Suspense } from "react"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { connection } from "next/server"
import { ApparitionFallback } from "@/components/seance/apparition-fallback"
import { Board } from "@/components/seance/board"
import { SeanceHeader } from "@/components/seance/seance-header"
import { SeanceLayout } from "@/components/seance/seance-layout"
import { SeanceAtmosphere } from "@/components/seance/seance-atmosphere"
import { QuestionForm } from "@/components/seance/question-form"
import { SeanceClient } from "@/components/seance/seance-client"
import {
  ConnectedNewSeanceButton,
  ConnectedVeilMeter,
} from "@/components/seance/seance-connected"
import { SeanceStateBoundary } from "@/components/seance/seance-state-boundary"
import { SeanceStatusLine } from "@/components/seance/seance-status-line"
import { SpiritLog } from "@/components/seance/spirit-log"
import { SESSION_COOKIE_NAME } from "@/lib/session/cookie"
import { buildInitialState } from "@/lib/session/initial-state"
import { sessionStore } from "@/lib/session/store"
import { getSpirit } from "@/lib/spirits/cached-catalog"

/**
 * Session-dependent part of the Seance_Screen. Render inside a <Suspense>
 * boundary: it reads the request cookie (read only) and then the store.
 */
export async function SeanceSession() {
  await connection()
  const cookieStore = await cookies()
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const session = sessionId ? sessionStore.get(sessionId) : undefined
  if (!session) redirect("/")

  const spirit = await getSpirit(session.spiritId)
  if (!spirit) redirect("/")

  return (
    <SeanceStateBoundary>
      <SeanceClient initial={buildInitialState(session, spirit)}>
        <SeanceAtmosphere />
        <SeanceHeader status={<SeanceStatusLine />} />
        <SeanceLayout
          main={
            <>
              <Board />
              <ConnectedVeilMeter />
              <QuestionForm />
              <ConnectedNewSeanceButton />
            </>
          }
          log={
            <Suspense fallback={<ApparitionFallback />}>
              <SpiritLog />
            </Suspense>
          }
        />
      </SeanceClient>
    </SeanceStateBoundary>
  )
}
