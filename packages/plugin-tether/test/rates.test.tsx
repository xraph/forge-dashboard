import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { LiveRates, RATES_POLL_MS, Sparkline } from "../src/components/rates"
import type { Rates } from "../src/types"
import { TENANT_ID, rates } from "./fixtures"
import { recordingClient, renderPage, stubClient } from "./harness"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function stat(label: string): HTMLElement {
  const cell = screen.getByText(label).closest('[data-slot="stat"]')
  if (!cell) throw new Error(`no stat cell for ${label}`)
  return cell as HTMLElement
}

const Tenant = () => <LiveRates tenantId={TENANT_ID} />
const Cell = () => <LiveRates />

describe("LiveRates", () => {
  it("reads one tenant's rates and formats them", async () => {
    const { client, queries } = recordingClient({ "rates.get": rates() })
    renderPage(Tenant, client)
    await screen.findByText("Messages in / s")
    expect(queries).toContainEqual({
      intent: "rates.get",
      params: { tenantId: TENANT_ID },
    })
    expect(stat("Messages in / s").textContent).toContain("13")
    expect(stat("Messages out / s").textContent).toContain("30")
    expect(stat("Bytes in").textContent).toContain("2.0 KiB/s")
    expect(stat("Bytes out").textContent).toContain("512 B/s")
    expect(screen.getByRole("group", { name: "Tenant rates" })).toBeTruthy()
  })

  it("asks for the cell total with no tenantId", async () => {
    const { client, queries } = recordingClient({
      "rates.get": rates({ scope: "cell", tenantId: undefined }),
    })
    renderPage(Cell, client)
    await screen.findByRole("group", { name: "Cell rates" })
    const reads = queries.filter((q) => q.intent === "rates.get")
    expect(reads[0].params ?? {}).not.toHaveProperty("tenantId")
  })

  it(`polls every ${RATES_POLL_MS} ms and draws a sparkline once it has two answers`, async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    let n = 0
    const { client, queries } = recordingClient({
      "rates.get": (): Rates => {
        n += 1
        return rates({
          at: `2026-10-22T08:00:${String(n).padStart(2, "0")}Z`,
          messagesInPerSec: n,
        })
      },
    })
    renderPage(Tenant, client)
    await screen.findByText("Messages in / s")
    expect(document.querySelector('[data-slot="sparkline"]')).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(RATES_POLL_MS)
    })
    expect(queries.filter((q) => q.intent === "rates.get")).toHaveLength(2)
    expect(
      within(stat("Messages in / s")).getByText("2.0", { exact: false })
    ).toBeTruthy()
    expect(
      stat("Messages in / s").querySelector('[data-slot="sparkline"]')
    ).not.toBeNull()
  })

  it("adds nothing to the history for an answer it has seen", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    renderPage(Tenant, stubClient({ "rates.get": rates() }))
    await screen.findByText("Messages in / s")
    await act(async () => {
      vi.advanceTimersByTime(RATES_POLL_MS * 3)
    })
    expect(document.querySelector('[data-slot="sparkline"]')).toBeNull()
  })
})

describe("Sparkline", () => {
  it("draws nothing for fewer than two values", () => {
    const { container } = render(<Sparkline values={[3]} />)
    expect(container.querySelector("svg")).toBeNull()
  })

  it("scales to its maximum and stays on the baseline when all are 0", () => {
    const { container } = render(<Sparkline values={[0, 5, 10]} />)
    const points = container.querySelector("polyline")?.getAttribute("points")
    expect(points).toBe("0.0,17.0 32.0,9.0 64.0,1.0")
    cleanup()
    const flat = render(<Sparkline values={[0, 0]} />)
    expect(
      flat.container.querySelector("polyline")?.getAttribute("points")
    ).toBe("0.0,17.0 64.0,17.0")
  })

  it("is hidden from assistive technology", () => {
    const { container } = render(<Sparkline values={[1, 2]} />)
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
      "true"
    )
  })
})
