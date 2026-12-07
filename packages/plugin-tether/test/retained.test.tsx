import { afterEach, describe, expect, it } from "vitest"
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { ContractError } from "@forge-go/dashboard-plugin"
import { RetainedPanel } from "../src/pages/retained"
import type { RetainedMessage } from "../src/types"
import { ACK, TENANT_ID, base64 } from "./fixtures"
import { recordingClient, renderPage, stubClient } from "./harness"

const Panel = () => <RetainedPanel tenantId={TENANT_ID} />

const STATUS = { topic: "devices/thermo-1/status", size: 13, qos: 1 }
const FIRMWARE = { topic: "broadcast/firmware", size: 2048, qos: 0 }

const STATUS_MESSAGE: RetainedMessage = {
  topic: STATUS.topic,
  qos: 1,
  size: 13,
  payload: base64('{"online":true}'),
  truncated: false,
  contentType: "application/json",
  payloadFormat: 1,
}

const READS = {
  "retained.list": { items: [FIRMWARE, STATUS] },
  "retained.get": STATUS_MESSAGE,
}

afterEach(() => {
  cleanup()
})

function row(topic: string): HTMLElement {
  return screen.getByText(topic).closest("tr") as HTMLElement
}

describe("RetainedPanel list", () => {
  it("lists every topic by default", async () => {
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText(STATUS.topic)
    expect(queries).toContainEqual({
      intent: "retained.list",
      params: { tenantId: TENANT_ID, filter: "#" },
    })
    expect(within(row(FIRMWARE.topic)).getByText("2.0 KiB")).toBeTruthy()
    expect(within(row(STATUS.topic)).getByText("13 B")).toBeTruthy()
    expect(screen.getByText("2 retained messages")).toBeTruthy()
  })

  it("applies a topic filter when submitted, not per keystroke", async () => {
    const { client, queries } = recordingClient({
      ...READS,
      "retained.list": (params?: unknown) =>
        (params as { filter: string }).filter === "#"
          ? { items: [FIRMWARE, STATUS] }
          : { items: [STATUS] },
    })
    renderPage(Panel, client)
    await screen.findByText(FIRMWARE.topic)
    const input = screen.getByLabelText("Topic filter")
    fireEvent.change(input, { target: { value: "devices/+/status" } })
    expect(queries.filter((q) => q.intent === "retained.list")).toHaveLength(1)
    fireEvent.click(screen.getByRole("button", { name: "Apply" }))
    await screen.findByText("1 retained message under devices/+/status")
    expect(queries).toContainEqual({
      intent: "retained.list",
      params: { tenantId: TENANT_ID, filter: "devices/+/status" },
    })
    expect(screen.queryByText(FIRMWARE.topic)).toBeNull()
  })

  it("says nothing is retained, naming the filter", async () => {
    renderPage(Panel, stubClient({ "retained.list": { items: [] } }))
    expect(
      await screen.findByText("Nothing retained for this tenant.")
    ).toBeTruthy()
  })
})

describe("RetainedPanel viewer", () => {
  it("reads the message when its row is viewed and shows the payload", async () => {
    const { client, queries } = recordingClient(READS)
    renderPage(Panel, client)
    await screen.findByText(STATUS.topic)
    expect(queries.some((q) => q.intent === "retained.get")).toBe(false)
    fireEvent.click(
      screen.getByRole("button", { name: `View ${STATUS.topic}` })
    )
    const payload = await screen.findByLabelText("Payload")
    expect(payload.textContent).toBe('{\n  "online": true\n}')
    expect(queries).toContainEqual({
      intent: "retained.get",
      params: { tenantId: TENANT_ID, topic: STATUS.topic },
    })
    expect(screen.getByText("JSON")).toBeTruthy()
    expect(screen.getByText("UTF-8")).toBeTruthy()
    expect(screen.getByText("application/json")).toBeTruthy()
  })

  it("switches text to hex and back", async () => {
    renderPage(Panel, stubClient(READS))
    await screen.findByText(STATUS.topic)
    fireEvent.click(
      screen.getByRole("button", { name: `View ${STATUS.topic}` })
    )
    await screen.findByLabelText("Payload")
    fireEvent.click(screen.getByRole("button", { name: "Show as hex" }))
    expect(screen.getByLabelText("Payload").textContent).toMatch(
      /^00000000 {2}7b 22 6f/
    )
    fireEvent.click(screen.getByRole("button", { name: "Show as text" }))
    expect(screen.getByLabelText("Payload").textContent).toContain('"online"')
  })

  it("shows binary as hex and says when the payload was cut", async () => {
    renderPage(
      Panel,
      stubClient({
        ...READS,
        "retained.get": {
          ...STATUS_MESSAGE,
          size: 200_000,
          payload: base64(new Uint8Array([0xff, 0x00, 0x10])),
          truncated: true,
          contentType: undefined,
          payloadFormat: undefined,
        },
      })
    )
    await screen.findByText(STATUS.topic)
    fireEvent.click(
      screen.getByRole("button", { name: `View ${STATUS.topic}` })
    )
    const payload = await screen.findByLabelText("Payload")
    expect(payload.textContent).toMatch(/^00000000 {2}ff 00 10/)
    expect(screen.getByText("First 64 KiB of 195 KiB")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Show as text" })).toBeNull()
  })

  it("shows the refusal when the message is gone", async () => {
    renderPage(
      Panel,
      stubClient({
        ...READS,
        "retained.get": () => {
          throw new ContractError("NOT_FOUND", "nothing retained there")
        },
      })
    )
    await screen.findByText(STATUS.topic)
    fireEvent.click(
      screen.getByRole("button", { name: `View ${STATUS.topic}` })
    )
    expect(await screen.findByText(/nothing retained there/)).toBeTruthy()
  })
})

describe("RetainedPanel delete", () => {
  it("deletes after a confirm", async () => {
    const { client, commands } = recordingClient(READS, {
      "retained.delete": ACK,
    })
    renderPage(Panel, client)
    await screen.findByText(STATUS.topic)
    fireEvent.click(
      screen.getByRole("button", { name: `Delete retained ${STATUS.topic}` })
    )
    expect(commands).toHaveLength(0)
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }))
    await waitFor(() =>
      expect(commands).toContainEqual({
        intent: "retained.delete",
        payload: { tenantId: TENANT_ID, topic: STATUS.topic },
      })
    )
  })

  it("keeps the dialog open with the refusal", async () => {
    renderPage(
      Panel,
      stubClient(READS, {
        "retained.delete": () => {
          throw new ContractError("UNAVAILABLE", "broker not running")
        },
      })
    )
    await screen.findByText(STATUS.topic)
    fireEvent.click(
      screen.getByRole("button", { name: `Delete retained ${STATUS.topic}` })
    )
    const dialog = await screen.findByRole("alertdialog")
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }))
    expect(
      await within(dialog).findByText(/Could not delete the retained message/)
    ).toBeTruthy()
  })
})
