import { cn } from "@/lib/utils"

type ApparitionTextProps = {
  text: string
  className?: string
}

/**
 * Text whose letters materialize from blur and low opacity. Each character is
 * keyed by its index, so streaming appends new spans (which play the
 * animation) and leaves earlier ones untouched. Plain inline spans, so the
 * text still reads and wraps as one paragraph.
 */
export function ApparitionText({ text, className }: ApparitionTextProps) {
  return (
    <p className={cn("whitespace-pre-wrap", className)}>
      {Array.from(text).map((char, index) => (
        <span key={index} className="apparition-char">
          {char}
        </span>
      ))}
    </p>
  )
}
