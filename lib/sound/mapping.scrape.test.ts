import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  createSeededRandom,
  panForBoardX,
  scrapeCentreHz,
  scrapeSchedule,
  slideSpeed,
} from "@/lib/sound/mapping"

describe("panForBoardX", () => {
  it("maps the board edges and centre", () => {
    expect(panForBoardX(0)).toBeCloseTo(-0.8, 10)
    expect(panForBoardX(50)).toBeCloseTo(0, 10)
    expect(panForBoardX(100)).toBeCloseTo(0.8, 10)
    expect(panForBoardX(25)).toBeCloseTo(-0.4, 10)
  })
  it("stays within -0.8 and 0.8 for every number and is 0 for NaN", () => {
    fc.assert(
      fc.property(fc.double(), (x) => {
        const pan = panForBoardX(x)
        expect(pan).toBeGreaterThanOrEqual(-0.8)
        expect(pan).toBeLessThanOrEqual(0.8)
      })
    )
    expect(panForBoardX(Number.NaN)).toBe(0)
    expect(panForBoardX(Number.POSITIVE_INFINITY)).toBeCloseTo(0.8, 10)
    expect(panForBoardX(Number.NEGATIVE_INFINITY)).toBeCloseTo(-0.8, 10)
  })
  it("does not decrease as x grows", () => {
    fc.assert(
      fc.property(
        fc.double({ noNaN: true }),
        fc.double({ noNaN: true }),
        (a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a]
          expect(panForBoardX(low)).toBeLessThanOrEqual(panForBoardX(high))
        }
      )
    )
  })
})

describe("scrapeCentreHz and slideSpeed", () => {
  it("covers 300 to 1800 Hz and rises with speed", () => {
    expect(scrapeCentreHz(0)).toBe(300)
    expect(scrapeCentreHz(0.05)).toBeCloseTo(1050, 6)
    expect(scrapeCentreHz(0.1)).toBe(1800)
    expect(scrapeCentreHz(5)).toBe(1800)
    expect(scrapeCentreHz(-1)).toBe(300)
    expect(scrapeCentreHz(Number.NaN)).toBe(300)
    fc.assert(
      fc.property(
        fc.double({ noNaN: true }),
        fc.double({ noNaN: true }),
        (a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a]
          expect(scrapeCentreHz(low)).toBeLessThanOrEqual(scrapeCentreHz(high))
          expect(scrapeCentreHz(a)).toBeGreaterThanOrEqual(300)
          expect(scrapeCentreHz(a)).toBeLessThanOrEqual(1800)
        }
      )
    )
  })
  it("divides distance by duration and falls back to 0.04", () => {
    expect(slideSpeed(90, 900)).toBeCloseTo(0.1, 10)
    expect(slideSpeed(undefined, 900)).toBe(0.04)
    expect(slideSpeed(Number.NaN, 900)).toBe(0.04)
    expect(slideSpeed(10, 0)).toBe(0.04)
  })
})

describe("scrapeSchedule", () => {
  it("is empty for a duration of 0 or less or not a number", () => {
    const random = createSeededRandom(1)
    expect(scrapeSchedule(0, 0.04, random)).toEqual([])
    expect(scrapeSchedule(-5, 0.04, random)).toEqual([])
    expect(scrapeSchedule(Number.NaN, 0.04, random)).toEqual([])
  })
  it("returns ordered steps inside the duration, with bounded levels and centres", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 900 }),
        fc.double({ min: 0, max: 0.5, noNaN: true }),
        fc.integer(),
        (durationMs, speed, seed) => {
          const steps = scrapeSchedule(
            durationMs,
            speed,
            createSeededRandom(seed)
          )
          expect(steps.length).toBeGreaterThanOrEqual(1)
          expect(steps[0].atMs).toBe(0)
          let previous = -1
          for (const step of steps) {
            expect(step.atMs).toBeGreaterThan(previous)
            expect(step.atMs).toBeLessThan(durationMs)
            expect(step.level).toBeGreaterThanOrEqual(0.1)
            expect(step.level <= 0.35 || step.level >= 0.65).toBe(true)
            expect(step.level).toBeLessThanOrEqual(1)
            expect(step.centreHz).toBeGreaterThanOrEqual(300)
            expect(step.centreHz).toBeLessThanOrEqual(1800)
            previous = step.atMs
          }
        }
      )
    )
  })
  it("is deterministic per seed and uses segments of 25 to 90 ms", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = scrapeSchedule(900, 0.04, createSeededRandom(seed))
        const b = scrapeSchedule(900, 0.04, createSeededRandom(seed))
        expect(a).toEqual(b)
        for (let i = 1; i < a.length; i++) {
          const gap = a[i].atMs - a[i - 1].atMs
          expect(gap).toBeGreaterThanOrEqual(25)
          expect(gap).toBeLessThanOrEqual(90)
        }
      })
    )
  })
  it("follows a bell-shaped speed: low at the ends, high in the middle", () => {
    const steps = scrapeSchedule(900, 0.1, createSeededRandom(5))
    const mid = steps.reduce((m, s) => Math.max(m, s.centreHz), 0)
    expect(steps[0].centreHz).toBe(300)
    expect(mid).toBeGreaterThanOrEqual(1700)
  })
  it("mixes sticking and slipping levels", () => {
    const steps = scrapeSchedule(900, 0.04, createSeededRandom(11))
    expect(steps.some((s) => s.level <= 0.35)).toBe(true)
    expect(steps.some((s) => s.level >= 0.65)).toBe(true)
  })
})
