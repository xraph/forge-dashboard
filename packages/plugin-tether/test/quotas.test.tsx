import { afterEach, describe, expect, it, vi } from "vitest"
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { ContractError } from "@forge-go/dashboard-plugin"
import { QuotasPanel, quotaRows } from "../src/pages/quotas"
import type { Tenant } from "../src/types"
import { TENANT_ID, quota } from "./fixtures"
import { recordingClient, renderPage, stubClient } from "./harness"

const Panel = () => <QuotasPanel tenantId={TENANT_ID} />

const READS = { "quotas.get": quota() }

const TENANT_USER = { operator: false, tenantId: TENANT_ID }

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function row(label: string): HTMLElement {
  return screen.getByText(label).closest("tr") as HTMLElement
}

describe("quotaRows", () => {
  it("counts each limit where the broker counts it", () => {
    const rows = quotaRows(quota())
    expect(rows.map((r) => [r.label, r.where])).toEqual([
      ["Connections", "across the cell"],
      ["Sessions", "on this node"],
      ["Messages in per second", "across the cell"],
      ["Session expiry", "the longest a client gets"],
    ])
    expect(rows[0]).toMatchObject({ used: "85", limit: "100", ratio: 0.85 })
    expect(rows[1]).toMatchObject({ used: "40", limit: "200", ratio: 0.2 })
    expect(rows[2]).toMatchObject({ used: "13", limit: "50", ratio: 0.25 })
    expect(rows[3]).toMatchObject({
      used: "7 days",
      limit: "Broker default",
      ratio: null,
    })
  })

  it("reads a 0 limit as unlimited, with no meter", () => {
    const rows = quotaRows(
      quota({
        limits: {
          maxConnections: 0,
          messagesPerSecond: 0,
          burst: 0,
          maxSessionExpirySeconds: 0,
          maxSessions: 0,
        },
      })
    )
    expect(rows.slice(0, 3).map((r) => [r.limit, r.ratio])).toEqual([
      ["Unlimited", null],
      ["Unlimited", null],
      ["Unlimited", null],
    ])
    expect(rows[2].detail).toBeUndefined()
  })

  it("names the burst, and this node's share in a cell", () => {
    expect(quotaRows(quota())[2].detail).toBe("Burst of 50.")
    expect(quotaRows(quota({ share: 0.5 }))[2].detail).toBe(
      "Burst of 50, this node may spend 50% of it."
    )
  })
})

describe("QuotasPanel", () => {
  it("reads the tenant's quota and draws a meter per measured limit", async () => {
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText("Connections")
    expect(queries).toContainEqual({
      intent: "quotas.get",
      params: { tenantId: TENANT_ID },
    })
    const meters = screen.getAllByRole("progressbar")
    expect(meters).toHaveLength(3)
    const connections = within(row("Connections")).getByRole("progressbar")
    expect(connections.getAttribute("aria-valuenow")).toBe("85")
    expect(connections.getAttribute("aria-label")).toBe("Connections used")
    expect(screen.getByText("Answered by node node-a.")).toBeTruthy()
  })

  it("marks a limit near or over its cap", async () => {
    renderPage(
      Panel,
      stubClient({ "quotas.get": quota({ connections: 120, sessions: 170 }) })
    )
    await screen.findByText("Connections")
    const over = within(row("Connections")).getByRole("progressbar")
    expect(over.getAttribute("aria-valuenow")).toBe("100")
    expect(over.className).toContain("bg-destructive")
    const near = within(row("Sessions")).getByRole("progressbar")
    expect(near.className).toContain("bg-warning")
  })

  it("polls every 10 seconds", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText("Connections")
    const reads = () => queries.filter((q) => q.intent === "quotas.get").length
    const before = reads()
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    expect(reads()).toBe(before + 1)
  })

  it("gives a tenant user no edit button", async () => {
    renderPage(Panel, stubClient({ ...READS, "session.info": TENANT_USER }))
    await screen.findByText("Connections")
    expect(screen.queryByRole("button", { name: "Edit limits" })).toBeNull()
  })
})

describe("QuotasPanel edit", () => {
  function updated(payload: unknown): Tenant {
    return {
      id: TENANT_ID,
      appId: "app",
      externalId: "acme",
      name: "Acme",
      enabled: true,
      limits: (payload as { limits: Tenant["limits"] }).limits,
      createdAt: "2026-10-01T09:00:00Z",
      updatedAt: "2026-10-01T09:00:00Z",
    }
  }

  it("starts from the current limits and sends all five", async () => {
    const { client, commands } = recordingClient(READS, {
      "tenants.update": updated,
    })
    renderPage(Panel, client)
    fireEvent.click(await screen.findByRole("button", { name: "Edit limits" }))
    const dialog = await screen.findByRole("dialog")
    const connections = within(dialog).getByLabelText(
      "Max connections"
    ) as HTMLInputElement
    expect(connections.value).toBe("100")
    expect(
      (within(dialog).getByLabelText("Burst") as HTMLInputElement).value
    ).toBe("")
    fireEvent.change(connections, { target: { value: "" } })
    fireEvent.change(within(dialog).getByLabelText("Max sessions"), {
      target: { value: "250" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Save limits" }))
    await waitFor(() =>
      expect(commands).toContainEqual({
        intent: "tenants.update",
        payload: {
          tenantId: TENANT_ID,
          limits: {
            maxConnections: 0,
            messagesPerSecond: 50,
            burst: 0,
            maxSessionExpirySeconds: 0,
            maxSessions: 250,
          },
        },
      })
    )
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("refuses a bad number before sending", async () => {
    const { client, commands } = recordingClient(READS, {
      "tenants.update": updated,
    })
    renderPage(Panel, client)
    fireEvent.click(await screen.findByRole("button", { name: "Edit limits" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.change(within(dialog).getByLabelText("Burst"), {
      target: { value: "2.5" },
    })
    fireEvent.click(within(dialog).getByRole("button", { name: "Save limits" }))
    expect(
      await within(dialog).findByText("Burst must be a whole number.")
    ).toBeTruthy()
    expect(commands).toHaveLength(0)
  })

  it("keeps the dialog open with the refusal", async () => {
    renderPage(
      Panel,
      stubClient(READS, {
        "tenants.update": () => {
          throw new ContractError("BAD_REQUEST", "limits must not be negative")
        },
      })
    )
    fireEvent.click(await screen.findByRole("button", { name: "Edit limits" }))
    const dialog = await screen.findByRole("dialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Save limits" }))
    expect(
      await within(dialog).findByText(/limits must not be negative/)
    ).toBeTruthy()
    expect(screen.getByRole("dialog")).toBeTruthy()
  })
})
