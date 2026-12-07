import type { ComponentType } from "react"
import { PluginLink, usePoll, useQuery } from "@forge-go/dashboard-plugin"
import type { PluginPageProps } from "@forge-go/dashboard-plugin"
import { PageHeader } from "@forge-go/dashboard-kit/components/page-header"
import { Section } from "@forge-go/dashboard-kit/components/section"
import { TetherBoundary } from "../components/boundary"
import { Counters } from "../components/counters"
import { LiveRates } from "../components/rates"
import { SessionGate } from "../session"
import type { Stats } from "../types"
import { TenantDetail } from "./tenant-detail"

/** Counters move continuously; ten seconds keeps them live and cheap. */
const POLL_MS = 10_000

const DESCRIPTION = "What this node is carrying right now, across every tenant."

/**
 * The plugin's landing page. An operator gets the node's totals; a tenant
 * user, who has one tenant and no node to look at, gets that tenant's page.
 */
export const OverviewPage: ComponentType<PluginPageProps> = () => (
  <SessionGate title="Overview" description={DESCRIPTION}>
    {(session) =>
      session.operator ? (
        <NodeOverview />
      ) : (
        <TenantDetail tenantId={session.tenantId ?? ""} />
      )
    }
  </SessionGate>
)

/**
 * The node's totals and the cell's live rates. `overview.stats` without a
 * `tenantId` is, for an operator, the sum over every tenant on this node,
 * never rows; `rates.get` without one is every tenant over every node.
 */
function NodeOverview() {
  const query = useQuery<Stats>("overview.stats")
  usePoll(query.refetch, POLL_MS)

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageHeader title="Overview" description={DESCRIPTION} />
      {/*
        keepPreviousData: the poll refetches on a timer, and a skeleton every
        ten seconds would make the page flicker instead of tick.
      */}
      <TetherBoundary
        title="Overview"
        query={query}
        skeletonRows={3}
        keepPreviousData
      >
        {(stats) => (
          <>
            <Counters stats={stats} />
            <p className="flex gap-4 text-sm">
              <PluginLink
                to="/tenants"
                className="underline underline-offset-4"
              >
                Manage tenants
              </PluginLink>
              <PluginLink to="/nodes" className="underline underline-offset-4">
                View nodes
              </PluginLink>
            </p>
          </>
        )}
      </TetherBoundary>
      {/*
        Its own boundary: the rates come from the load reports and poll
        faster, and a failure of one read must not hide the other.
      */}
      <Section
        title="Live rates"
        description="Across every node of the cell. They move once per load interval, two seconds by default."
      >
        <LiveRates />
      </Section>
    </section>
  )
}
