import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, screen, within } from "@testing-library/react"
import { ContractError } from "@forge-go/dashboard-plugin"
import { NodesPage } from "../src/pages/nodes"
import { TENANT_ID, node } from "./fixtures"
import {
  failingClient,
  recordingClient,
  renderPage,
  stubClient,
} from "./harness"

const SELF = node()
const PEER = node({
  nodeId: "node-b",
  self: false,
  connections: 10,
  rates: {
    messagesInPerSec: 0,
    messagesOutPerSec: 0.5,
    bytesInPerSec: 0,
    bytesOutPerSec: 0,
  },
})

const CELL = { "nodes.list": { clustered: true, items: [SELF, PEER] } }

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function row(id: string): HTMLElement {
  return screen.getByText(id).closest("tr") as HTMLElement
}

describe("NodesPage", () => {
  it("lists every node and marks this one", async () => {
    renderPage(NodesPage, stubClient(CELL))
    await screen.findByText("node-a")
    expect(within(row("node-a")).getByText("this node")).toBeTruthy()
    expect(within(row("node-b")).queryByText("this node")).toBeNull()
    expect(within(row("node-a")).getByText("1,234")).toBeTruthy()
    expect(within(row("node-a")).getByText("40 / 81")).toBeTruthy()
    expect(
      within(row("node-a")).getByText("4.0 KiB/s / 1.5 KiB/s")
    ).toBeTruthy()
    expect(
      within(row("node-a")).getByText("1,000,000 in, 2,000,000 out")
    ).toBeTruthy()
    expect(within(row("node-b")).getByText("0 / 0.5")).toBeTruthy()
    expect(screen.getByText("2 nodes")).toBeTruthy()
    expect(screen.queryByText(/runs alone/)).toBeNull()
  })

  it("says when the broker runs alone", async () => {
    renderPage(
      NodesPage,
      stubClient({
        "nodes.list": { clustered: false, items: [node({ nodeId: "single" })] },
      })
    )
    expect(
      await screen.findByText("This broker runs alone, not in a cell.")
    ).toBeTruthy()
  })

  it("polls every 5 seconds", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    const { client, queries } = recordingClient(CELL)
    renderPage(NodesPage, client)
    await screen.findByText("node-a")
    const reads = () => queries.filter((q) => q.intent === "nodes.list").length
    const before = reads()
    await act(async () => {
      vi.advanceTimersByTime(5_000)
    })
    expect(reads()).toBe(before + 1)
  })

  it("tells a tenant user it is for operators, without asking", async () => {
    const { client, queries } = recordingClient({
      "session.info": { operator: false, tenantId: TENANT_ID },
    })
    renderPage(NodesPage, client)
    expect(
      await screen.findByText(/The node list is for Tether operators/)
    ).toBeTruthy()
    expect(queries.some((q) => q.intent === "nodes.list")).toBe(false)
  })

  it("explains a stopped broker", async () => {
    renderPage(
      NodesPage,
      failingClient(new ContractError("UNAVAILABLE", "broker not running"))
    )
    expect(
      await screen.findByText(/Tether's broker is not running on this node/)
    ).toBeTruthy()
  })
})
