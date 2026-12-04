import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import { cn } from "@/lib/utils"

type ExchangeCardProps = {
  question: string
  spiritName: string
  /** Board_Answer spelled for this exchange. Legacy exchanges have none. */
  boardAnswer?: string | null
  /**
   * Marks the newest entry. `live` is the row of the question being asked and
   * `recorded` is the first stored entry; the log wrapper decides which one is
   * really the newest (see SpiritLogShell). Older entries leave it unset.
   */
  latest?: "live" | "recorded"
  /** True for the live row while the answer is still being spelled. */
  inProgress?: boolean
  className?: string
}

/**
 * One entry of the Spirit Log: what was asked, who answered, and the one word
 * the board spelled. The word is the largest thing in the card.
 *
 * The word's letter spacing is CSS only, so it stays one text node and a
 * screen reader reads it as a word. A visually hidden "The board spelled: "
 * prefix names it for assistive technology. The newest word stays hidden
 * (`invisible`, so it is hidden from assistive technology too) while the
 * planchette is still spelling it, using the `data-pending` and `data-live`
 * attributes of the `group/log` wrapper in SpiritLogShell.
 */
export function ExchangeCard({
  question,
  spiritName,
  boardAnswer,
  latest,
  inProgress = false,
  className,
}: ExchangeCardProps) {
  const hasWord = typeof boardAnswer === "string" && boardAnswer !== ""

  return (
    <article
      className={cn(
        "relative isolate flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground",
        inProgress ? "border-ember/60" : "border-border",
        className
      )}
      aria-busy={inProgress ? "true" : undefined}
      data-in-progress={inProgress ? "true" : undefined}
    >
      <div className="flex flex-col gap-1">
        <span className="text-xs tracking-wide text-muted-foreground uppercase">
          You asked
        </span>
        <p className="text-sm break-words whitespace-pre-wrap">{question}</p>
      </div>
      <div className="flex flex-col gap-2">
        <span className="font-heading text-sm text-foreground [text-shadow:0_0_12px_var(--glow)]">
          {spiritName}
        </span>
        {hasWord ? (
          <p
            data-board-word
            data-latest={latest}
            className={cn(
              "self-center rounded-md border py-3 pr-[calc(1.25rem-0.3em)] pl-5 text-center font-heading text-3xl tracking-[0.3em] break-words text-foreground uppercase [text-shadow:0_0_18px_var(--glow)]",
              // The newest word carries the red accent. A stored first entry
              // gives it up while a live row is showing (that row is newer).
              latest === "live" &&
                "border-ember group-data-[pending=true]/log:invisible",
              latest === "recorded" &&
                "border-ember group-data-[live=true]/log:border-border group-data-[pending=true]/log:group-data-[live=false]/log:invisible",
              latest === undefined && "border-border"
            )}
          >
            <span className="sr-only">{BOARD_SPELLED_PREFIX}</span>
            {boardAnswer}
          </p>
        ) : null}
      </div>
    </article>
  )
}
