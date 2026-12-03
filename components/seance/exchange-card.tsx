import { BOARD_SPELLED_PREFIX } from "@/lib/board/answer"
import { cn } from "@/lib/utils"

type ExchangeCardProps = {
  question: string
  reply: string
  spiritName: string
  /** Board_Answer spelled for this exchange. Legacy exchanges have none. */
  boardAnswer?: string | null
  /** True for the live row while the reply is still streaming. */
  inProgress?: boolean
  className?: string
}

export function ExchangeCard({
  question,
  reply,
  spiritName,
  boardAnswer,
  inProgress = false,
  className,
}: ExchangeCardProps) {
  return (
    <article
      className={cn(
        "relative isolate flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground",
        inProgress && "border-primary",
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
      <div className="flex flex-col gap-1">
        <span className="font-heading text-sm text-foreground [text-shadow:0_0_12px_var(--glow)]">
          {spiritName}
        </span>
        {typeof boardAnswer === "string" && boardAnswer !== "" ? (
          <p className="text-xs break-words text-muted-foreground">
            {`${BOARD_SPELLED_PREFIX}${boardAnswer}`}
          </p>
        ) : null}
        <p className="text-sm break-words whitespace-pre-wrap">{reply}</p>
      </div>
    </article>
  )
}
