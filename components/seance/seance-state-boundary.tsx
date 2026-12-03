"use client"

import { Fragment, type ReactNode } from "react"
import { useRouter } from "next/navigation"

/**
 * Keys the SeanceClient subtree by the router's bfcacheId. A push or replace
 * navigation creates a fresh segment (new id), so the stream reducer starts
 * clean. Back/forward and router.refresh() keep the same id, so the live row
 * survives (Activity preserves the state).
 */
export function SeanceStateBoundary({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter()

  return <Fragment key={bfcacheId}>{children}</Fragment>
}
