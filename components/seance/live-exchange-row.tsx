import { ExchangeCard } from "@/components/seance/exchange-card"
import type { LiveExchange } from "@/lib/stream/live-exchange"

type LiveExchangeRowProps = {
  live: LiveExchange
}

/**
 * The In_Progress_Exchange. Stateless: all text comes from props. It carries
 * aria-busy while streaming and deliberately has no live-region attribute, so
 * the Board stays the only region that announces the reply.
 */
export function LiveExchangeRow({ live }: LiveExchangeRowProps) {
  const streaming = live.phase === "streaming"

  return (
    <div
      data-live-exchange-row
      aria-busy={streaming ? "true" : undefined}
      className="animate-in duration-500 fade-in motion-reduce:animate-none"
    >
      <ExchangeCard
        question={live.question}
        reply={live.reply}
        spiritName={live.spiritName}
        inProgress={streaming}
      />
    </div>
  )
}
