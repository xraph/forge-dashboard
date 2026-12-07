import type { ComponentType } from "react"
import { usePoll, useQuery } from "@forge-go/dashboard-plugin"
import type { PluginPageProps } from "@forge-go/dashboard-plugin"
import { Badge } from "@forge-go/dashboard-kit/components/badge"
import { PageHeader } from "@forge-go/dashboard-kit/components/page-header"
import { ResourceTable } from "@forge-go/dashboard-kit/components/resource-table"
import type { Column } from "@forge-go/dashboard-kit/components/resource-table"
import { Section } from "@forge-go/dashboard-kit/components/section"
import { Timestamp } from "@forge-go/dashboard-kit/components/timestamp"
import { TetherBoundary } from "../components/boundary"
import {
  formatByteRate,
  formatCount,
  formatRate,
  formatUptime,
} from "../format"
import { SessionGate } from "../session"
import type { BrokerNode, NodesList } from "../types"

/** Each node reports every load interval; five seconds keeps the rows fresh. */
const POLL_MS = 5_000

const DESCRIPTION =
  "Every broker node of the cell, from the load reports the nodes share."

/**
 * The cell's nodes, for an operator. The nav is fixed when the plugin is
 * defined and cannot drop this entry for a tenant user, who may not read it,
 * so they get a sentence instead of a refusal.
 */
export const NodesPage: ComponentType<PluginPageProps> = () => (
  <SessionGate title="Nodes" description={DESCRIPTION}>
    {(session) =>
      session.operator ? (
        <NodeList />
      ) : (
        <section className="flex min-w-0 flex-col gap-4">
          <PageHeader title="Nodes" description={DESCRIPTION} />
          <p className="text-sm text-muted-foreground">
            The node list is for Tether operators. Your tenant&apos;s own
            numbers are on its overview.
          </p>
        </section>
      )
    }
  </SessionGate>
)

function NodeList() {
  const query = useQuery<NodesList>("nodes.list")
  usePoll(query.refetch, POLL_MS)

  const columns: Column<BrokerNode>[] = [
    {
      id: "node",
      header: "Node",
      className: "font-medium",
      cell: (n) => (
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs">{n.nodeId}</span>
          {n.self && <Badge variant="outline">this node</Badge>}
        </span>
      ),
    },
    { id: "uptime", header: "Uptime", cell: (n) => formatUptime(n.startedAt) },
    {
      id: "connections",
      header: "Connections",
      align: "end",
      cell: (n) => formatCount(n.connections),
    },
    {
      id: "messages",
      header: "Messages in / out per s",
      align: "end",
      cell: (n) =>
        `${formatRate(n.rates.messagesInPerSec)} / ${formatRate(n.rates.messagesOutPerSec)}`,
    },
    {
      id: "bytes",
      header: "Bytes in / out",
      align: "end",
      cell: (n) =>
        `${formatByteRate(n.rates.bytesInPerSec)} / ${formatByteRate(n.rates.bytesOutPerSec)}`,
    },
    {
      id: "totals",
      header: "Messages since start",
      align: "end",
      cell: (n) =>
        `${formatCount(n.messagesIn)} in, ${formatCount(n.messagesOut)} out`,
    },
    {
      id: "report",
      header: "Last report",
      // A node's report time is on its own clock.
      cell: (n) => <Timestamp value={n.at} label="report" />,
    },
  ]

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageHeader title="Nodes" description={DESCRIPTION} />
      <Section aria-label="Node list">
        <TetherBoundary
          title="Nodes"
          query={query}
          skeletonRows={3}
          keepPreviousData
        >
          {(data) => {
            const nodes = data.items ?? []
            return (
              <>
                <ResourceTable<BrokerNode>
                  columns={columns}
                  rows={nodes}
                  rowKey={(n) => n.nodeId}
                  caption={`${nodes.length} ${nodes.length === 1 ? "node" : "nodes"}`}
                  emptyMessage="No node has reported."
                />
                {!data.clustered && (
                  <p className="px-4 pb-3 text-xs text-muted-foreground">
                    This broker runs alone, not in a cell.
                  </p>
                )}
              </>
            )
          }}
        </TetherBoundary>
      </Section>
    </section>
  )
}
