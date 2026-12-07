import { useState } from "react"
import { usePoll, useQuery } from "@forge-go/dashboard-plugin"
import { StatGrid } from "@forge-go/dashboard-kit/components/stat-grid"
import type { StatItem } from "@forge-go/dashboard-kit/components/stat-grid"
import { TetherBoundary } from "./boundary"
import { formatByteRate, formatRate } from "../format"
import type { RateFigures, Rates } from "../types"

/**
 * The broker samples its counters once per load interval, two seconds by
 * default, so a faster poll reads the same figures twice. Three seconds sees
 * every other sample at worst and keeps the strip moving.
 */
export const RATES_POLL_MS = 3_000

/** How many answers the sparklines remember: about two minutes. */
export const RATES_HISTORY = 40

interface Sample extends RateFigures {
  at: string
}

/**
 * The last `RATES_HISTORY` distinct answers, oldest first. A poll that brings
 * back the same `at` adds nothing. Kept in the component, so the history
 * starts again when the page is opened: the contract has no series to read.
 */
function useHistory(rates: Rates | undefined): Sample[] {
  const [history, setHistory] = useState<Sample[]>([])
  const [seen, setSeen] = useState<string | undefined>(undefined)
  // Adjusting state while rendering, React's pattern for state derived from
  // a changing prop: no effect, no extra render pass with stale history.
  if (rates && rates.at !== seen) {
    setSeen(rates.at)
    setHistory((prev) => [...prev, rates].slice(-RATES_HISTORY))
  }
  return history
}

/**
 * A line of the recent values, scaled to its own maximum. Decorative: the
 * number beside it is what a screen reader gets.
 */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const width = 64
  const height = 18
  const max = Math.max(...values)
  const step = width / (values.length - 1)
  const points = values
    .map((v, i) => {
      const y = max === 0 ? height - 1 : height - 1 - (v / max) * (height - 2)
      return `${(i * step).toFixed(1)},${y.toFixed(1)}`
    })
    .join(" ")
  return (
    <svg
      data-slot="sparkline"
      aria-hidden="true"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="ml-2 inline-block align-middle text-muted-foreground"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

const FIGURES: {
  key: keyof RateFigures
  label: string
  format: (n: number) => string
}[] = [
  { key: "messagesInPerSec", label: "Messages in / s", format: formatRate },
  { key: "messagesOutPerSec", label: "Messages out / s", format: formatRate },
  { key: "bytesInPerSec", label: "Bytes in", format: formatByteRate },
  { key: "bytesOutPerSec", label: "Bytes out", format: formatByteRate },
]

/**
 * `rates.get`, polled: one tenant's rates over the cell, or with no
 * `tenantId` (an operator's overview) every tenant's over every node.
 */
export function LiveRates({ tenantId }: { tenantId?: string }) {
  const query = useQuery<Rates>(
    "rates.get",
    tenantId === undefined ? undefined : { tenantId }
  )
  usePoll(query.refetch, RATES_POLL_MS)
  const history = useHistory(query.data)

  return (
    <TetherBoundary
      title="Rates"
      query={query}
      skeletonRows={1}
      // A skeleton every three seconds would blink instead of tick.
      keepPreviousData
    >
      {(rates) => {
        const items: StatItem[] = FIGURES.map((f) => ({
          label: f.label,
          value: (
            <>
              {f.format(rates[f.key])}
              <Sparkline values={history.map((s) => s[f.key])} />
            </>
          ),
        }))
        return (
          <StatGrid
            items={items}
            aria-label={rates.scope === "cell" ? "Cell rates" : "Tenant rates"}
          />
        )
      }}
    </TetherBoundary>
  )
}
