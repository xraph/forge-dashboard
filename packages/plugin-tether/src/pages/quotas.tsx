import { useEffect, useId, useRef, useState } from "react"
import type { FormEvent } from "react"
import { useCommand, usePoll, useQuery } from "@forge-go/dashboard-plugin"
import type { CommandState } from "@forge-go/dashboard-plugin"
import { Button } from "@forge-go/dashboard-kit/components/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@forge-go/dashboard-kit/components/dialog"
import { Progress } from "@forge-go/dashboard-kit/components/progress"
import { Section } from "@forge-go/dashboard-kit/components/section"
import { cn } from "@forge-go/dashboard-kit/lib/utils"
import { TetherBoundary, TetherCommandAlert } from "../components/boundary"
import {
  LimitFields,
  limitInputs,
  readLimits,
} from "../components/limit-fields"
import type { LimitInputs } from "../components/limit-fields"
import { formatCount, formatRate, formatSeconds } from "../format"
import { useSession } from "../session"
import type { Limits, Quota, Tenant, UpdateTenantInput } from "../types"

const POLL_MS = 10_000

/** From here a meter turns to the warning colour. */
const NEAR = 0.8

interface Row {
  label: string
  /** Where the number is counted, which differs per limit. */
  where: string
  used: string
  /** The limit as text, or what 0 means for this one. */
  limit: string
  /** used / limit, or null when there is no limit to measure against. */
  ratio: number | null
  detail?: string
}

/**
 * One row per limit, counted the way the broker enforces it. Connections and
 * the message rate are over the whole cell; sessions are this node's, since
 * `maxSessions` is a limit per node; the session expiry is the cap the broker
 * applies, its own default where the tenant set none.
 */
export function quotaRows(q: Quota): Row[] {
  const ratio = (used: number, limit: number) =>
    limit > 0 ? used / limit : null
  const share =
    q.share > 0 && q.share < 1
      ? `, this node may spend ${Math.round(q.share * 100)}% of it`
      : ""
  return [
    {
      label: "Connections",
      where: "across the cell",
      used: formatCount(q.connections),
      limit:
        q.limits.maxConnections > 0
          ? formatCount(q.limits.maxConnections)
          : "Unlimited",
      ratio: ratio(q.connections, q.limits.maxConnections),
    },
    {
      label: "Sessions",
      where: "on this node",
      used: formatCount(q.sessions),
      limit:
        q.limits.maxSessions > 0
          ? formatCount(q.limits.maxSessions)
          : "Unlimited",
      ratio: ratio(q.sessions, q.limits.maxSessions),
      detail: "Open connections and the sessions persistent clients kept.",
    },
    {
      label: "Messages in per second",
      where: "across the cell",
      used: formatRate(q.messagesInPerSec),
      limit:
        q.limits.messagesPerSecond > 0
          ? formatRate(q.limits.messagesPerSecond)
          : "Unlimited",
      ratio: ratio(q.messagesInPerSec, q.limits.messagesPerSecond),
      detail:
        q.limits.messagesPerSecond > 0
          ? `Burst of ${formatCount(q.burst)}${share}.`
          : undefined,
    },
    {
      label: "Session expiry",
      where: "the longest a client gets",
      used: formatSeconds(q.sessionExpirySeconds),
      limit:
        q.limits.maxSessionExpirySeconds > 0
          ? formatSeconds(q.limits.maxSessionExpirySeconds)
          : "Broker default",
      ratio: null,
    },
  ]
}

// Written out in full so Tailwind finds them. The kit's Progress draws its
// own track and indicator, so the colour reaches the indicator from the root.
const OVER = "[&_[data-slot=progress-indicator]]:bg-destructive"
const NEAR_CAP = "[&_[data-slot=progress-indicator]]:bg-warning"

function Meter({ label, ratio }: { label: string; ratio: number }) {
  const percent = Math.min(100, Math.round(ratio * 100))
  return (
    <Progress
      value={percent}
      aria-label={`${label} used`}
      className={cn(
        "w-32",
        ratio >= 1 ? OVER : ratio >= NEAR ? NEAR_CAP : undefined
      )}
    />
  )
}

/**
 * The Quotas tab of a tenant: each limit next to what the tenant uses of it,
 * polled. An operator can change the limits here; `tenants.update` is the
 * set-quota command, and it refreshes this read.
 */
export function QuotasPanel({ tenantId }: { tenantId: string }) {
  const session = useSession()
  const query = useQuery<Quota>("quotas.get", { tenantId })
  usePoll(query.refetch, POLL_MS)
  const [editing, setEditing] = useState(false)
  const operator = session.data?.operator === true

  return (
    <>
      <Section
        aria-label="Quotas"
        actions={
          operator && query.data ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
            >
              Edit limits
            </Button>
          ) : undefined
        }
      >
        <TetherBoundary
          title="Quotas"
          query={query}
          skeletonRows={4}
          keepPreviousData
        >
          {(q) => (
            <table className="w-full text-sm">
              <caption className="caption-bottom pt-3 text-left text-xs text-muted-foreground">
                {`Answered by node ${q.nodeId}.`}
              </caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="px-4 py-2 font-normal">
                    Limit
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-normal">
                    In use
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-normal">
                    Allowed
                  </th>
                  <th scope="col" className="px-4 py-2 font-normal">
                    <span className="sr-only">Meter</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {quotaRows(q).map((row) => (
                  <tr key={row.label} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <span className="font-medium">{row.label}</span>{" "}
                      <span className="text-xs text-muted-foreground">
                        {row.where}
                      </span>
                      {row.detail && (
                        <span className="block text-xs text-muted-foreground">
                          {row.detail}
                        </span>
                      )}
                    </th>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.used}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.limit}
                    </td>
                    <td className="px-4 py-3">
                      {row.ratio !== null && (
                        <Meter label={row.label} ratio={row.ratio} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TetherBoundary>
      </Section>

      {operator && query.data && (
        <EditLimitsDialog
          tenantId={tenantId}
          limits={query.data.limits}
          open={editing}
          onOpenChange={setEditing}
        />
      )}
    </>
  )
}

/**
 * Sets every limit of a tenant at once through `tenants.update`. All five are
 * sent, so clearing an input sets that limit back to 0, the broker's default.
 * Like the create dialog it refuses to close while the command is in flight.
 */
export function EditLimitsDialog({
  tenantId,
  limits,
  open,
  onOpenChange,
}: {
  tenantId: string
  limits: Limits
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const update = useCommand<Tenant>("tenants.update")
  const { reset } = update

  useEffect(() => {
    if (open) reset()
  }, [open, reset])

  const locked = update.loading

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (!next && locked) {
          details.cancel()
          return
        }
        onOpenChange(next)
      }}
      disablePointerDismissal={locked}
    >
      <DialogContent showCloseButton={!locked} className="sm:max-w-lg">
        <EditLimitsForm
          tenantId={tenantId}
          initial={limits}
          command={update}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function EditLimitsForm({
  tenantId,
  initial,
  command,
  onClose,
}: {
  tenantId: string
  initial: Limits
  command: CommandState<Tenant>
  onClose: () => void
}) {
  const base = useId()
  // Read once: a poll that lands while the form is open must not overwrite
  // what is being typed.
  const [values, setValues] = useState<LimitInputs>(() => limitInputs(initial))
  const [problem, setProblem] = useState<string | null>(null)
  const sending = useRef(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending.current || command.loading) return
    const read = readLimits(values)
    if ("problem" in read) return setProblem(read.problem)
    setProblem(null)

    const payload: UpdateTenantInput = { tenantId, limits: read.limits }
    sending.current = true
    let result: Tenant | undefined
    try {
      result = await command.execute(payload)
    } finally {
      sending.current = false
    }
    if (result === undefined) return
    onClose()
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="contents" noValidate>
      <DialogHeader>
        <DialogTitle>Edit limits</DialogTitle>
        <DialogDescription>
          Leave a limit empty for the broker&apos;s default. Every limit is
          saved, so emptying one sets it back to the default.
        </DialogDescription>
      </DialogHeader>

      <LimitFields
        idPrefix={`${base}-limits`}
        values={values}
        onChange={setValues}
      />

      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : (
        <TetherCommandAlert
          error={command.error}
          title="Could not change the limits"
        />
      )}

      <DialogFooter>
        <DialogClose
          render={<Button type="button" variant="outline" />}
          disabled={command.loading}
        >
          Cancel
        </DialogClose>
        <Button type="submit" disabled={command.loading}>
          Save limits
        </Button>
      </DialogFooter>
    </form>
  )
}
