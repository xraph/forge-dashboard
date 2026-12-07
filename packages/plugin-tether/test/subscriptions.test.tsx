import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react"
import { ContractError } from "@forge-go/dashboard-plugin"
import {
  SubscriptionsPanel,
  subscriptionOptions,
} from "../src/pages/subscriptions"
import { TENANT_ID, subscription, subscriptions } from "./fixtures"
import {
  failingClient,
  recordingClient,
  renderPage,
  stubClient,
} from "./harness"

const Panel = () => <SubscriptionsPanel tenantId={TENANT_ID} />

const THERMO = subscription()
const GATE = subscription({
  clientId: "gate-1",
  filter: "$share/gates/broadcast/#",
  qos: 0,
  noLocal: true,
  retainAsPublished: true,
  retainHandling: 2,
  identifier: 7,
  connected: false,
})

const READS = {
  "subscriptions.list": subscriptions(GATE, THERMO),
  "nodes.list": { clustered: false, items: [] },
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function row(filter: string): HTMLElement {
  return screen.getByText(filter).closest("tr") as HTMLElement
}

describe("subscriptionOptions", () => {
  it("names nothing for a 3.1.1 subscription", () => {
    expect(subscriptionOptions(THERMO)).toEqual([])
  })

  it("names every MQTT 5 option that is set", () => {
    expect(subscriptionOptions(GATE)).toEqual([
      "no local",
      "retain as published",
      "no retained",
      "id 7",
    ])
    expect(subscriptionOptions(subscription({ retainHandling: 1 }))).toEqual([
      "retained on new only",
    ])
  })
})

describe("SubscriptionsPanel", () => {
  it("reads the tenant's subscriptions", async () => {
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText("devices/thermo-1/down")
    expect(queries).toContainEqual({
      intent: "subscriptions.list",
      params: { tenantId: TENANT_ID },
    })
  })

  it("shows filter, client, QoS, options and state per row", async () => {
    renderPage(Panel, stubClient(READS))
    await screen.findByText("devices/thermo-1/down")
    const headers = screen
      .getAllByRole("columnheader")
      .map((h) => h.textContent)
    expect(headers).toEqual(["Filter", "Client ID", "QoS", "Options", "State"])
    const gate = row("$share/gates/broadcast/#")
    expect(within(gate).getByText("gate-1")).toBeTruthy()
    expect(within(gate).getByText("no local")).toBeTruthy()
    expect(within(gate).getByText("id 7")).toBeTruthy()
    expect(within(gate).getByText("offline")).toBeTruthy()
    const thermo = row("devices/thermo-1/down")
    expect(within(thermo).getByLabelText("no options")).toBeTruthy()
    expect(within(thermo).getByText("connected")).toBeTruthy()
    expect(screen.getByText("2 subscriptions")).toBeTruthy()
  })

  it("searches the rows it has, by client ID or filter", async () => {
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText("devices/thermo-1/down")
    const reads = queries.length
    fireEvent.change(screen.getByLabelText("Search subscriptions"), {
      target: { value: "GATE" },
    })
    expect(screen.queryByText("devices/thermo-1/down")).toBeNull()
    expect(screen.getByText("$share/gates/broadcast/#")).toBeTruthy()
    expect(screen.getByText("1 of 2 subscriptions")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Search subscriptions"), {
      target: { value: "nothing-like-this" },
    })
    expect(screen.getByText("No subscription matches the search.")).toBeTruthy()
    expect(queries.length).toBe(reads)
  })

  it("says so when the tenant has none", async () => {
    renderPage(
      Panel,
      stubClient({ ...READS, "subscriptions.list": subscriptions() })
    )
    expect(
      await screen.findByText("No subscriptions on this tenant's sessions.")
    ).toBeTruthy()
  })

  it("polls every 10 seconds", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText("devices/thermo-1/down")
    const reads = () =>
      queries.filter((q) => q.intent === "subscriptions.list").length
    const before = reads()
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    expect(reads()).toBe(before + 1)
  })

  it("tells an operator about clean sessions on other nodes only in a cell", async () => {
    renderPage(Panel, stubClient(READS))
    await screen.findByText("devices/thermo-1/down")
    expect(
      screen.queryByText(/clean session served by another node/)
    ).toBeNull()
    cleanup()

    renderPage(
      Panel,
      stubClient({ ...READS, "nodes.list": { clustered: true, items: [] } })
    )
    expect(
      await screen.findByText(/clean session served by another node/)
    ).toBeTruthy()
  })

  it("always tells a tenant user, who may not read nodes.list", async () => {
    const { client, queries } = recordingClient({
      "session.info": { operator: false, tenantId: TENANT_ID },
      "subscriptions.list": subscriptions(THERMO),
    })
    renderPage(Panel, client)
    expect(
      await screen.findByText(/clean session served by another node/)
    ).toBeTruthy()
    expect(queries.some((q) => q.intent === "nodes.list")).toBe(false)
  })

  it("explains a stopped broker", async () => {
    renderPage(
      Panel,
      failingClient(new ContractError("UNAVAILABLE", "broker not running"))
    )
    expect(
      await screen.findByText(/Tether's broker is not running on this node/)
    ).toBeTruthy()
  })
})
