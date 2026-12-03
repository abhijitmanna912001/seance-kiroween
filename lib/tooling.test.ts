import fc from "fast-check"
import { describe, expect, it } from "vitest"

import { cn } from "@/lib/utils"

describe("test tooling smoke test", () => {
  it("runs a trivial test and resolves the @/ alias", () => {
    expect(1 + 1).toBe(2)
    expect(cn("a", false && "b", "c")).toBe("a c")
  })

  it("runs fast-check properties with the configured number of runs", () => {
    let runs = 0

    fc.assert(
      fc.property(fc.integer(), (n) => {
        runs += 1
        return n + 0 === n
      })
    )

    expect(runs).toBeGreaterThanOrEqual(100)
    expect(fc.readConfigureGlobal().numRuns).toBe(100)
  })
})
