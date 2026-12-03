import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SoundProvider } from "@/components/sound/sound-provider"
import { SoundToggle } from "@/components/sound/sound-toggle"
import { FakeAudioContext } from "@/lib/sound/test-support/fake-audio"

vi.mock("next/navigation", () => ({ usePathname: () => "/" }))

const instances: TestContext[] = []
let failNextResume = false

class TestContext extends FakeAudioContext {
  resumeCalls = 0
  constructor() {
    super(() => {})
    instances.push(this)
  }
  override async resume() {
    this.resumeCalls++
    if (failNextResume) {
      failNextResume = false
      throw new Error("blocked")
    }
    await super.resume()
  }
  addEventListener() {}
  removeEventListener() {}
}

function Harness() {
  return (
    <SoundProvider>
      <SoundToggle />
    </SoundProvider>
  )
}

const toggle = () => screen.getByRole("button")

describe("SoundProvider", () => {
  beforeEach(() => {
    instances.length = 0
    failNextResume = false
    window.localStorage.clear()
    vi.stubGlobal("AudioContext", TestContext)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("is off by default and constructs no AudioContext", async () => {
    render(<Harness />)
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    await act(async () => {})
    expect(instances).toHaveLength(0)
  })

  it("creates the context synchronously inside the toggle click", async () => {
    render(<Harness />)
    act(() => {
      fireEvent.click(toggle())
      // Before any await: constructed and resume requested.
      expect(instances).toHaveLength(1)
      expect(instances[0].resumeCalls).toBe(1)
    })
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
    expect(window.localStorage.getItem("seance:sound")).toBe("on")
    // Turning it off reflects at once and persists.
    act(() => {
      fireEvent.click(toggle())
    })
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    expect(window.localStorage.getItem("seance:sound")).toBe("off")
  })

  it("restores a stored on, stays unpressed, and starts on the first pointerdown", async () => {
    window.localStorage.setItem("seance:sound", "on")
    render(<Harness />)
    await act(async () => {})
    expect(instances).toHaveLength(0)
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    act(() => {
      fireEvent.pointerDown(document.body)
      expect(instances).toHaveLength(1)
    })
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
    // The one-shot listeners are gone: no second context.
    fireEvent.pointerDown(document.body)
    expect(instances).toHaveLength(1)
  })

  it("ignores modifier-only keys and starts on any other key", async () => {
    window.localStorage.setItem("seance:sound", "on")
    render(<Harness />)
    await act(async () => {})
    fireEvent.keyDown(document.body, { key: "Shift" })
    fireEvent.keyDown(document.body, { key: "Meta" })
    expect(instances).toHaveLength(0)
    act(() => {
      fireEvent.keyDown(document.body, { key: "a" })
    })
    expect(instances).toHaveLength(1)
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
  })

  it("does not double-handle the toggle", async () => {
    window.localStorage.setItem("seance:sound", "on")
    render(<Harness />)
    await act(async () => {})
    fireEvent.pointerDown(toggle())
    fireEvent.keyDown(toggle(), { key: "Enter" })
    expect(instances).toHaveLength(0)
    act(() => {
      fireEvent.click(toggle())
    })
    expect(instances).toHaveLength(1)
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
    expect(instances).toHaveLength(1)
  })

  it("retries on the next gesture after a rejected resume", async () => {
    failNextResume = true
    render(<Harness />)
    act(() => {
      fireEvent.click(toggle())
    })
    await act(async () => {})
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    act(() => {
      fireEvent.pointerDown(document.body)
    })
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
    expect(instances).toHaveLength(1)
  })

  it("treats a throwing localStorage as off and keeps working", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied")
    })
    render(<Harness />)
    await act(async () => {})
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    act(() => {
      fireEvent.click(toggle())
    })
    await waitFor(() =>
      expect(toggle()).toHaveAttribute("aria-pressed", "true")
    )
  })

  it("treats an unrecognized stored value as off", async () => {
    window.localStorage.setItem("seance:sound", "loud")
    render(<Harness />)
    await act(async () => {})
    fireEvent.pointerDown(document.body)
    expect(instances).toHaveLength(0)
  })

  it("makes the toggle a no-op, with a description, when AudioContext is missing", async () => {
    vi.stubGlobal("AudioContext", undefined)
    render(<Harness />)
    await act(async () => {})
    expect(toggle()).toHaveAttribute(
      "aria-description",
      "Sound is unavailable in this browser"
    )
    fireEvent.click(toggle())
    await act(async () => {})
    expect(toggle()).toHaveAttribute("aria-pressed", "false")
    expect(window.localStorage.getItem("seance:sound")).toBeNull()
  })

  it("renders on the server without touching storage or AudioContext", () => {
    window.localStorage.setItem("seance:sound", "on")
    const getItem = vi.spyOn(Storage.prototype, "getItem")
    const html = renderToString(<Harness />)
    expect(getItem).not.toHaveBeenCalled()
    expect(instances).toHaveLength(0)
    // The server markup is the off state, whatever is stored.
    expect(html).toContain('aria-pressed="false"')
  })
})
