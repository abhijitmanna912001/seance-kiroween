import { ExchangeCard } from "@/components/seance/exchange-card"
import type { Exchange } from "@/lib/session/types"
import { cn } from "@/lib/utils"

type SpiritLogListProps = {
  /** Recorded Exchanges, oldest first, as stored in the Session_Store. */
  exchanges: readonly Exchange[]
  spiritName: string
  className?: string
}

export function SpiritLogList({
  exchanges,
  spiritName,
  className,
}: SpiritLogListProps) {
  const newestFirst = [...exchanges].reverse()

  return (
    <ol className={cn("flex flex-col gap-3", className)}>
      {newestFirst.map((exchange, index) => (
        <li key={exchange.id}>
          <ExchangeCard
            question={exchange.question}
            spiritName={spiritName}
            boardAnswer={exchange.boardAnswer}
            latest={index === 0 ? "recorded" : undefined}
          />
        </li>
      ))}
    </ol>
  )
}
