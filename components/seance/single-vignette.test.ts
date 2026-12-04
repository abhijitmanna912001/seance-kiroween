import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Source checks for Requirements 5.3 and 6. They guard the files, so a second
// vignette or a memo hook cannot slip back in unnoticed.

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return walk(path)
    return /\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : []
  })
}

const sources = ["app", "components", "lib"].flatMap(walk)
const read = (path: string) => readFileSync(path, "utf8")

describe("single vignette and flicker", () => {
  it("renders vignette-layer only in SeanceAtmosphere (and styles it in globals.css)", () => {
    const files = sources.filter((f) => read(f).includes("vignette-layer"))
    expect(files.sort()).toEqual(
      ["app/globals.css", "components/seance/seance-atmosphere.tsx"].sort()
    )
  })

  it("has no board-flicker anywhere", () => {
    expect(sources.filter((f) => read(f).includes("board-flicker"))).toEqual([])
  })

  it("keeps the static page gradient off the Seance_Screen only", () => {
    expect(read("app/seance/page.tsx")).toContain(
      "<VeilAtmosphere vignette={false} />"
    )
    for (const page of ["app/page.tsx", "app/error.tsx", "app/not-found.tsx"]) {
      expect(read(page)).toContain("<VeilAtmosphere />")
    }
  })

  it.each([
    "components/seance/seance-atmosphere.tsx",
    "components/seance/ouija-board.tsx",
    "components/seance/question-form.tsx",
  ])("%s uses no memo hooks (React Compiler is on)", (file) => {
    expect(read(file)).not.toMatch(/useMemo|useCallback|React\.memo|\bmemo\(/)
  })

  it("SeanceAtmosphere has no refs, effects, state or timers", () => {
    const text = read("components/seance/seance-atmosphere.tsx")
    expect(text).not.toMatch(
      /useRef|useEffect|useLayoutEffect|useState|requestAnimationFrame|setInterval|setTimeout/
    )
  })

  it("the mapping imports nothing (no lib/board, lib/sound, React or DOM)", () => {
    const imports = read("lib/atmosphere/mapping.ts").match(/^import .*$/gm)
    expect(imports ?? []).toEqual([])
  })
})
