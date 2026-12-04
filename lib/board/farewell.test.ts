// Feature: spirit-voices, Group 2: the plain farewell line
// **Validates: Requirements 9.2, 8.5**
import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { FAREWELL_TEXT, farewellVisible } from "@/lib/board/farewell"
import type { SessionStatus } from "@/lib/session/types"

const statuses: readonly SessionStatus[] = ["open", "closing", "closed"]

describe("farewell text", () => {
  it("is the fixed plain line", () => {
    expect(FAREWELL_TEXT).toBe("The séance has ended.")
  })
})

describe("farewellVisible", () => {
  it("is hidden while the session is open", () => {
    for (const initialStatus of statuses) {
      for (const goodbyeDone of [false, true]) {
        expect(
          farewellVisible({
            sessionStatus: "open",
            initialStatus,
            goodbyeDone,
          })
        ).toBe(false)
      }
    }
  })

  it("shows at once when an ended session was loaded", () => {
    for (const sessionStatus of ["closing", "closed"] as const) {
      for (const initialStatus of ["closing", "closed"] as const) {
        expect(
          farewellVisible({ sessionStatus, initialStatus, goodbyeDone: false })
        ).toBe(true)
      }
    }
  })

  it("waits for GOODBYE when the session closes live", () => {
    expect(
      farewellVisible({
        sessionStatus: "closing",
        initialStatus: "open",
        goodbyeDone: false,
      })
    ).toBe(false)
    expect(
      farewellVisible({
        sessionStatus: "closed",
        initialStatus: "open",
        goodbyeDone: false,
      })
    ).toBe(false)
    expect(
      farewellVisible({
        sessionStatus: "closing",
        initialStatus: "open",
        goodbyeDone: true,
      })
    ).toBe(true)
    expect(
      farewellVisible({
        sessionStatus: "closed",
        initialStatus: "open",
        goodbyeDone: true,
      })
    ).toBe(true)
  })

  it("property: never visible while open, otherwise visible exactly when loaded ended or GOODBYE is done", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...statuses),
        fc.constantFrom(...statuses),
        fc.boolean(),
        (sessionStatus, initialStatus, goodbyeDone) => {
          const visible = farewellVisible({
            sessionStatus,
            initialStatus,
            goodbyeDone,
          })
          if (sessionStatus === "open") {
            expect(visible).toBe(false)
          } else {
            expect(visible).toBe(initialStatus !== "open" || goodbyeDone)
          }
        }
      )
    )
  })
})
