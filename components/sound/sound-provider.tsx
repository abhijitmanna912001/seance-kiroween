"use client"

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { usePathname } from "next/navigation"

import type { AmbientSoundHandle } from "@/lib/sound/engine"

export type SoundPreference = "on" | "off"

export interface SoundContextValue {
  /** The stored choice. Not proof that sound is playing. */
  preference: SoundPreference
  /** True only while an AudioContext is running and the engine exists. */
  audioActive: boolean
  /** False when the browser has no AudioContext or the engine failed to build. */
  audioAvailable: boolean
  setPreference(next: SoundPreference): void
  /** Reports a User_Gesture from a component that handles its own click. */
  notifyGesture(): void
  /**
   * A ref, not state. `.current` is null until a gesture has created the
   * context and the engine module has loaded. Read it only in event handlers
   * and effects, never during render.
   */
  engineRef: RefObject<AmbientSoundHandle | null>
}

export const SoundContext = createContext<SoundContextValue | null>(null)

const STORAGE_KEY = "seance:sound"
/** Context state changes within this window of our own request are ours. */
const SELF_CHANGE_WINDOW_MS = 1000
const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  "Shift",
  "Control",
  "Alt",
  "AltGraph",
  "Meta",
  "OS",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Fn",
  "FnLock",
  "Hyper",
  "Super",
  "Symbol",
  "SymbolLock",
])

/** Stands in outside a provider (tests, isolated components): all no-ops. */
const INERT_VALUE: SoundContextValue = {
  preference: "off",
  audioActive: false,
  audioAvailable: false,
  setPreference() {},
  notifyGesture() {},
  engineRef: { current: null },
}

/** Impure clock read, kept outside components on purpose. */
function selfChangeDeadline() {
  return Date.now() + SELF_CHANGE_WINDOW_MS
}

function isSelfChange(deadline: number) {
  return Date.now() < deadline
}

function closeQuietly(context: AudioContext) {
  context.close().catch(() => {})
}

/** Fades and closes whatever exists. Safe to call with nothing running. */
function disposeAudio(
  engineRef: RefObject<AmbientSoundHandle | null>,
  contextRef: RefObject<AudioContext | null>
) {
  const engine = engineRef.current
  const context = contextRef.current
  engineRef.current = null
  contextRef.current = null
  if (engine) engine.dispose().catch(() => {})
  else if (context) closeQuietly(context)
}

export function SoundProvider({ children }: { children: ReactNode }) {
  // Fixed literals: server render and first client render match. Nothing here
  // reads localStorage, window or AudioContext (Constraint 1).
  const [preference, setPreferenceState] = useState<SoundPreference>("off")
  const [audioActive, setAudioActiveState] = useState(false)
  const [audioAvailable, setAudioAvailableState] = useState(true)
  // Bumped after a failed start so the gesture listeners re-attach.
  const [attempt, setAttempt] = useState(0)

  const engineRef = useRef<AmbientSoundHandle | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  // Mirrors of state for event handlers. Written only in handlers and effects.
  const preferenceRef = useRef<SoundPreference>("off")
  const activeRef = useRef(false)
  const availableRef = useRef(true)
  const startingRef = useRef(false)
  const unmountedRef = useRef(false)
  const selfChangeUntilRef = useRef(0)

  function commitActive(next: boolean) {
    activeRef.current = next
    setAudioActiveState(next)
  }

  function fail() {
    commitActive(false)
    setAttempt((n) => n + 1)
  }

  /**
   * Runs synchronously inside the gesture: constructs the context and calls
   * resume() before anything is awaited. The engine module loads afterwards.
   */
  function startAudio() {
    if (
      !availableRef.current ||
      startingRef.current ||
      activeRef.current ||
      unmountedRef.current
    ) {
      return
    }
    startingRef.current = true
    let context: AudioContext
    let resumed: Promise<unknown>
    try {
      context = contextRef.current ?? new AudioContext()
      contextRef.current = context
      selfChangeUntilRef.current = selfChangeDeadline()
      resumed = engineRef.current
        ? engineRef.current.resume()
        : context.resume()
    } catch {
      startingRef.current = false
      fail()
      return
    }
    void finishStart(context, resumed)
  }

  async function finishStart(context: AudioContext, resumed: Promise<unknown>) {
    try {
      await resumed
      let engine = engineRef.current
      if (!engine) {
        let engineModule: typeof import("@/lib/sound/engine")
        try {
          engineModule = await import("@/lib/sound/engine")
        } catch {
          // Keep the context. The next gesture retries the import.
          fail()
          return
        }
        // Turned off or unmounted while the module loaded.
        if (unmountedRef.current || contextRef.current !== context) return
        try {
          engine = engineModule.createSoundEngine(context)
        } catch {
          contextRef.current = null
          closeQuietly(context)
          availableRef.current = false
          setAudioAvailableState(false)
          commitActive(false)
          return
        }
        engineRef.current = engine
      }
      if (unmountedRef.current || preferenceRef.current !== "on") {
        disposeAudio(engineRef, contextRef)
        return
      }
      engine.fadeIn()
      commitActive(true)
    } catch {
      fail()
    } finally {
      startingRef.current = false
    }
  }

  function setPreference(next: SoundPreference) {
    if (!availableRef.current) return
    preferenceRef.current = next
    setPreferenceState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Keep the in-memory preference.
    }
    if (next === "on") {
      startAudio()
    } else {
      commitActive(false)
      disposeAudio(engineRef, contextRef)
    }
  }

  function notifyGesture() {
    if (preferenceRef.current === "on") startAudio()
  }

  // The latest handlers, for effects that must not re-subscribe every render.
  const latest = useRef({ startAudio, fail, commitActive })
  useEffect(() => {
    latest.current = { startAudio, fail, commitActive }
  })

  // Restore the stored choice and detect support, after hydration.
  useEffect(() => {
    unmountedRef.current = false
    let stored: SoundPreference = "off"
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) === "on" ? "on" : "off"
    } catch {
      // Unreadable storage means off.
    }
    // Restoring after hydration is the one place state must be set in an
    // effect: reading storage during render would break server/client parity.
    /* eslint-disable react-hooks/set-state-in-effect */
    preferenceRef.current = stored
    setPreferenceState(stored)
    const available = typeof window.AudioContext === "function"
    availableRef.current = available
    setAudioAvailableState(available)
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      unmountedRef.current = true
      disposeAudio(engineRef, contextRef)
    }
  }, [])

  // Gesture_Listeners: attached only while sound is wanted but not playing.
  useEffect(() => {
    if (preference !== "on" || audioActive || !audioAvailable) return
    function remove() {
      document.removeEventListener("pointerdown", onGesture)
      document.removeEventListener("keydown", onGesture)
    }
    function onGesture(event: Event) {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-sound-toggle]")
      ) {
        return
      }
      if (event instanceof KeyboardEvent && MODIFIER_KEYS.has(event.key)) return
      remove()
      latest.current.startAudio()
    }
    document.addEventListener("pointerdown", onGesture)
    document.addEventListener("keydown", onGesture)
    return remove
  }, [preference, audioActive, audioAvailable, attempt])

  // Tab visibility (8.5, 8.6) and unrequested context state changes (10.3, 10.4).
  useEffect(() => {
    const context = contextRef.current
    const engine = engineRef.current
    if (!context || !engine) return

    function onVisibility() {
      if (!engine || !activeRef.current) return
      selfChangeUntilRef.current = selfChangeDeadline()
      if (document.hidden) {
        engine.fadeOut({ suspend: true }).catch(() => {})
      } else {
        engine
          .resume()
          .then(() => engine.fadeIn())
          .catch(() => latest.current.fail())
      }
    }
    function onState() {
      if (!context || !engine) return
      if (isSelfChange(selfChangeUntilRef.current)) return
      const state: string = context.state
      if (
        activeRef.current &&
        (state === "suspended" || state === "interrupted")
      ) {
        latest.current.fail()
      } else if (
        !activeRef.current &&
        state === "running" &&
        preferenceRef.current === "on"
      ) {
        engine.fadeIn()
        latest.current.commitActive(true)
      }
    }
    document.addEventListener("visibilitychange", onVisibility)
    context.addEventListener("statechange", onState)
    return () => {
      document.removeEventListener("visibilitychange", onVisibility)
      context.removeEventListener("statechange", onState)
    }
  }, [audioActive, attempt])

  // Route changes (8.4, 4.7): dip the master gain and return to the full veil
  // level when the Veil_Screen is shown.
  const pathname = usePathname()
  const previousPathname = useRef(pathname)
  useEffect(() => {
    if (previousPathname.current === pathname) return
    previousPathname.current = pathname
    const engine = engineRef.current
    if (!engine || !activeRef.current) return
    try {
      if (pathname === "/") engine.setVeil(100)
      engine
        .fadeOut()
        .then(() => {
          if (!document.hidden) engine.fadeIn()
        })
        .catch(() => {})
    } catch {
      // Sound must never break navigation.
    }
  }, [pathname])

  const value: SoundContextValue = {
    preference,
    audioActive,
    audioAvailable,
    setPreference,
    notifyGesture,
    engineRef,
  }
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
}

export function useSound(): SoundContextValue {
  return useContext(SoundContext) ?? INERT_VALUE
}
