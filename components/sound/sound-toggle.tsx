"use client"

import { SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react"

import { useSound } from "@/components/sound/sound-provider"
import { Button } from "@/components/ui/button"

/**
 * Shows the real Audio_Active state, not the stored preference. A stored "on"
 * with no gesture yet reads as not pressed.
 */
export function SoundToggle() {
  const { audioActive, audioAvailable, setPreference, notifyGesture } =
    useSound()
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      data-sound-toggle=""
      aria-pressed={audioActive}
      aria-label={audioActive ? "Mute the séance" : "Unmute the séance"}
      aria-description={
        audioAvailable ? undefined : "Sound is unavailable in this browser"
      }
      onClick={() => {
        notifyGesture()
        setPreference(audioActive ? "off" : "on")
      }}
    >
      {audioActive ? (
        <SpeakerHigh aria-hidden="true" />
      ) : (
        <SpeakerSlash aria-hidden="true" />
      )}
    </Button>
  )
}
