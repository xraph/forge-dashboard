import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useCommand, useQuery } from "@forge-go/dashboard-plugin"
import { Badge } from "@forge-go/dashboard-kit/components/badge"
import { Button } from "@forge-go/dashboard-kit/components/button"
import { ConfirmDialog } from "@forge-go/dashboard-kit/components/confirm-dialog"
import { DescriptionList } from "@forge-go/dashboard-kit/components/detail-layout"
import { IconButton } from "@forge-go/dashboard-kit/components/icon-button"
import { Input } from "@forge-go/dashboard-kit/components/input"
import { ResourceTable } from "@forge-go/dashboard-kit/components/resource-table"
import type { Column } from "@forge-go/dashboard-kit/components/resource-table"
import { Section } from "@forge-go/dashboard-kit/components/section"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@forge-go/dashboard-kit/components/sheet"
import { EyeIcon } from "@forge-go/dashboard-kit/icons"
import { TetherBoundary, TetherCommandAlert } from "../components/boundary"
import { formatBytes } from "../format"
import { decodeBase64, hexDump, payloadView } from "../payload"
import type { Ack, Retained, RetainedList, RetainedMessage } from "../types"

/** Every topic but `$SYS`, which is what the broker reads an empty filter as. */
const ALL = "#"

const ID = ({ children }: { children: string }) => (
  <span className="font-mono text-xs">{children}</span>
)

/**
 * The Retained tab of a tenant: the retained messages under a topic filter,
 * each one viewable with its payload and deletable. Not polled: listing walks
 * the tenant's retained store, and retained messages change seldom. The
 * filter is applied when submitted, not per keystroke, for the same reason.
 */
export function RetainedPanel({ tenantId }: { tenantId: string }) {
  const [draft, setDraft] = useState(ALL)
  const [filter, setFilter] = useState(ALL)
  const query = useQuery<RetainedList>("retained.list", { tenantId, filter })
  const remove = useCommand<Ack>("retained.delete")
  const [viewing, setViewing] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Retained | null>(null)
  const inputId = useId()

  function apply(event: FormEvent) {
    event.preventDefault()
    const next = draft.trim() === "" ? ALL : draft.trim()
    setDraft(next)
    if (next === filter) query.refetch()
    else setFilter(next)
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const result = await remove.execute({
      tenantId,
      topic: pendingDelete.topic,
    })
    if (result !== undefined) setPendingDelete(null)
  }

  const columns: Column<Retained>[] = [
    {
      id: "topic",
      header: "Topic",
      className: "font-medium",
      cell: (r) => <ID>{r.topic}</ID>,
    },
    { id: "qos", header: "QoS", align: "end", cell: (r) => String(r.qos) },
    {
      id: "size",
      header: "Size",
      align: "end",
      cell: (r) => formatBytes(r.size),
    },
  ]

  return (
    <>
      <Section
        aria-label="Retained messages"
        actions={
          <form
            onSubmit={apply}
            className="flex items-center gap-2"
            role="search"
          >
            <label
              htmlFor={inputId}
              className="text-xs whitespace-nowrap text-muted-foreground"
            >
              Topic filter
            </label>
            <Input
              id={inputId}
              value={draft}
              spellCheck={false}
              autoComplete="off"
              className="w-56 font-mono"
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button type="submit" variant="outline" size="sm">
              Apply
            </Button>
          </form>
        }
      >
        <TetherBoundary
          title="Retained messages"
          query={query}
          skeletonRows={4}
        >
          {(data) => {
            const items = data.items ?? []
            return (
              <ResourceTable<Retained>
                columns={columns}
                rows={items}
                rowKey={(r) => r.topic}
                caption={`${items.length} retained ${items.length === 1 ? "message" : "messages"}${filter === ALL ? "" : ` under ${filter}`}`}
                emptyMessage={
                  filter === ALL
                    ? "Nothing retained for this tenant."
                    : `Nothing retained under ${filter}.`
                }
                rowActions={(r) => (
                  <>
                    <IconButton
                      label={`View ${r.topic}`}
                      icon={EyeIcon}
                      onClick={() => setViewing(r.topic)}
                    />
                    <IconButton
                      variant="destructive"
                      label={`Delete retained ${r.topic}`}
                      onClick={() => {
                        remove.reset()
                        setPendingDelete(r)
                      }}
                    />
                  </>
                )}
              />
            )
          }}
        </TetherBoundary>
      </Section>

      <Sheet
        open={viewing !== null}
        onOpenChange={(open) => !open && setViewing(null)}
      >
        <SheetContent className="data-[side=right]:sm:max-w-2xl">
          {viewing !== null && (
            <RetainedViewer tenantId={tenantId} topic={viewing} />
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={`Delete the retained message on “${pendingDelete?.topic ?? ""}”?`}
        description="New subscribers to the topic stop receiving it. Clients that already have it keep their copy."
        confirmLabel="Delete"
        pending={remove.loading}
        onConfirm={() => void confirmDelete()}
      >
        <TetherCommandAlert
          error={remove.error}
          title="Could not delete the retained message"
        />
      </ConfirmDialog>
    </>
  )
}

/**
 * One retained message with its payload, read when the sheet opens. The
 * sheet's content mounts only while it is open, so closing it ends the read.
 */
export function RetainedViewer({
  tenantId,
  topic,
}: {
  tenantId: string
  topic: string
}) {
  const query = useQuery<RetainedMessage>("retained.get", { tenantId, topic })

  return (
    <>
      <SheetHeader>
        <SheetTitle>Retained message</SheetTitle>
        <SheetDescription className="font-mono text-xs break-all">
          {topic}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        <TetherBoundary title="Retained message" query={query} skeletonRows={4}>
          {(m) => <Payload message={m} />}
        </TetherBoundary>
      </div>
    </>
  )
}

function Payload({ message }: { message: RetainedMessage }) {
  const view = payloadView(message)
  const [hex, setHex] = useState(false)
  const shown = message.truncated
    ? `First ${formatBytes(64 * 1024)} of ${formatBytes(message.size)}`
    : formatBytes(message.size)

  const items = [
    { term: "QoS", value: String(message.qos) },
    { term: "Size", value: shown },
    {
      term: "Content type",
      value: message.contentType ? <ID>{message.contentType}</ID> : "Not given",
    },
    {
      term: "Payload format",
      value:
        message.payloadFormat === 1
          ? "UTF-8"
          : message.payloadFormat === 0
            ? "Bytes"
            : "Not given",
    },
  ]

  const asHex = view.kind === "binary" || hex
  let body = ""
  if (view.kind === "binary") body = view.hex
  else if (view.kind === "text") {
    body = hex ? hexDump(decodeBase64(message.payload)) : view.text
  }

  return (
    <>
      <DescriptionList items={items} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">
          Payload{" "}
          <Badge variant="outline">
            {view.kind === "empty"
              ? "empty"
              : asHex
                ? "hex"
                : view.json
                  ? "JSON"
                  : "text"}
          </Badge>
        </span>
        {view.kind === "text" && (
          <Button variant="outline" size="sm" onClick={() => setHex(!hex)}>
            {hex ? "Show as text" : "Show as hex"}
          </Button>
        )}
      </div>
      {view.kind === "empty" ? (
        <p className="text-sm text-muted-foreground">The payload is empty.</p>
      ) : (
        <pre
          aria-label="Payload"
          className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre"
        >
          {body}
        </pre>
      )}
    </>
  )
}
