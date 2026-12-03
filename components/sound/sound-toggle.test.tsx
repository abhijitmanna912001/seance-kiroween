import { fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import {
  SoundContext,
  type SoundContextValue,
} from "@/components/sound/sound-provider"
import { SoundToggle } from "@/components/sound/sound-toggle"

function renderToggle(overrides: Partial<SoundContextValue> = {}) {
  const value: SoundContextValue = {
    preference: "off",
    audioActive: false,
    audioAvailable: true,
    setPreference: vi.fn(),
    notifyGesture: vi.fn(),
    engineRef: { current: null },
    ...overrides,
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
  )
  render(<SoundToggle />, { wrapper })
  return value
}

describe("SoundToggle", () => {
  it("keeps a fixed name and reflects state in aria-pressed", () => {
    renderToggle({ audioActive: false })
    const off = screen.getByRole("button", { name: "Séance sound" })
    expect(off.getAttribute("aria-pressed")).toBe("false")
  })

  it("is pressed when audio is active", () => {
    renderToggle({ audioActive: true, preference: "on" })
    const on = screen.getByRole("button", { name: "Séance sound" })
    expect(on.getAttribute("aria-pressed")).toBe("true")
  })

  it("click notifies the gesture and flips the preference", () => {
    const value = renderToggle({ audioActive: false })
    fireEvent.click(screen.getByRole("button", { name: "Séance sound" }))
    expect(value.notifyGesture).toHaveBeenCalledTimes(1)
    expect(value.setPreference).toHaveBeenCalledWith("on")
  })

  it("turns off when active", () => {
    const value = renderToggle({ audioActive: true, preference: "on" })
    fireEvent.click(screen.getByRole("button", { name: "Séance sound" }))
    expect(value.setPreference).toHaveBeenCalledWith("off")
  })

  it("describes unavailability only when audio is unavailable", () => {
    renderToggle({ audioAvailable: false })
    expect(
      screen
        .getByRole("button", { name: "Séance sound" })
        .getAttribute("aria-description")
    ).toBe("Sound is unavailable in this browser")
  })
})
