import { useState } from "react"
import { usePoll, useQuery } from "@forge-go/dashboard-plugin"
import { Badge } from "@forge-go/dashboard-kit/components/badge"
import { FilterBar } from "@forge-go/dashboard-kit/components/filter-bar"
import { NoneCell } from "@forge-go/dashboard-kit/components/none-cell"
import { ResourceTable } from "@forge-go/dashboard-kit/components/resource-table"
import type { Column } from "@forge-go/dashboard-kit/components/resource-table"
import { Section } from "@forge-go/dashboard-kit/components/section"
import { TetherBoundary } from "../components/boundary"
import { useSession } from "../session"
import type { NodesList, Subscription, SubscriptionsList } from "../types"

const POLL_MS = 10_000

const ID = ({ children }: { children: string }) => (
  <span className="font-mono text-xs">{children}</span>
)

/** One row per subscription: a client may hold the same filter once. */
const rowKey = (s: Subscription) => `${s.clientId}\u0000${s.filter}`

/** The MQTT 5 options a subscription set, as short tags. */
export function subscriptionOptions(s: Subscription): string[] {
  const out: string[] = []
  if (s.noLocal) out.push("no local")
  if (s.retainAsPublished) out.push("retain as published")
  if (s.retainHandling === 1) out.push("retained on new only")
  if (s.retainHandling === 2) out.push("no retained")
  if (s.identifier !== undefined && s.identifier > 0) {
    out.push(`id ${s.identifier}`)
  }
  return out
}

/** A search over the client ID and the filter, case-insensitive. */
function matches(s: Subscription, search: string): boolean {
  const q = search.trim().toLowerCase()
  if (q === "") return true
  return (
    s.clientId.toLowerCase().includes(q) || s.filter.toLowerCase().includes(q)
  )
}

/**
 * Whether to say that a clean session on another node lists nothing here.
 * Only an operator may read `nodes.list`, so an operator is told when the
 * broker is in a cell; a tenant user, who cannot tell, is always told.
 */
function useCellNote(): boolean {
  const session = useSession()
  const operator = session.data?.operator === true
  const nodes = useQuery<NodesList>("nodes.list", undefined, {
    enabled: operator,
  })
  if (!session.data) return false
  return operator ? nodes.data?.clustered === true : true
}

/**
 * The Subscriptions tab of a tenant: every filter its sessions hold, with
 * QoS and the MQTT 5 options, polled like the clients tab. The search runs
 * over the rows already read, so typing costs the broker nothing.
 */
export function SubscriptionsPanel({ tenantId }: { tenantId: string }) {
  const query = useQuery<SubscriptionsList>("subscriptions.list", {
    tenantId,
  })
  usePoll(query.refetch, POLL_MS)
  const [search, setSearch] = useState("")
  const cellNote = useCellNote()

  const columns: Column<Subscription>[] = [
    {
      id: "filter",
      header: "Filter",
      className: "font-medium",
      cell: (s) => <ID>{s.filter}</ID>,
    },
    {
      id: "client",
      header: "Client ID",
      cell: (s) => <ID>{s.clientId}</ID>,
    },
    { id: "qos", header: "QoS", align: "end", cell: (s) => String(s.qos) },
    {
      id: "options",
      header: "Options",
      className: "whitespace-normal",
      cell: (s) => {
        const tags = subscriptionOptions(s)
        if (tags.length === 0) return <NoneCell label="options" />
        return (
          <span className="flex flex-wrap gap-1">
            {tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </span>
        )
      },
    },
    {
      id: "state",
      header: "State",
      cell: (s) => (
        <Badge variant={s.connected ? "outline" : "secondary"}>
          {s.connected ? "connected" : "offline"}
        </Badge>
      ),
    },
  ]

  return (
    <Section
      aria-label="Subscription list"
      actions={
        <FilterBar
          search={{
            value: search,
            onChange: setSearch,
            label: "Search subscriptions",
            placeholder: "Client ID or filter",
          }}
        />
      }
    >
      <TetherBoundary
        title="Subscriptions"
        query={query}
        skeletonRows={4}
        keepPreviousData
      >
        {(data) => {
          const all = data.items ?? []
          const rows = all.filter((s) => matches(s, search))
          const caption =
            rows.length === all.length
              ? `${all.length} ${all.length === 1 ? "subscription" : "subscriptions"}`
              : `${rows.length} of ${all.length} subscriptions`
          return (
            <>
              <ResourceTable<Subscription>
                columns={columns}
                rows={rows}
                rowKey={rowKey}
                caption={caption}
                emptyMessage={
                  all.length === 0
                    ? "No subscriptions on this tenant's sessions."
                    : "No subscription matches the search."
                }
              />
              {cellNote && (
                <p className="px-4 pb-3 text-xs text-muted-foreground">
                  In a cell, a clean session served by another node shows no
                  subscriptions here: it never stores them.
                </p>
              )}
            </>
          )
        }}
      </TetherBoundary>
    </Section>
  )
}
