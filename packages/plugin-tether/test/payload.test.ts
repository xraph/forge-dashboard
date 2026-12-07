import { describe, expect, it } from "vitest"
import { decodeBase64, hexDump, payloadView } from "../src/payload"
import type { RetainedMessage } from "../src/types"
import { base64 } from "./fixtures"

function message(over: Partial<RetainedMessage>): RetainedMessage {
  return {
    topic: "t",
    qos: 0,
    size: 0,
    payload: "",
    truncated: false,
    ...over,
  }
}

describe("decodeBase64", () => {
  it("decodes what Go's JSON makes of []byte", () => {
    expect(Array.from(decodeBase64("AAH/"))).toEqual([0, 1, 255])
    expect(decodeBase64("")).toHaveLength(0)
  })
})

describe("hexDump", () => {
  it("prints offset, sixteen bytes and their ASCII per line", () => {
    const bytes = new Uint8Array(18).map((_, i) => 0x41 + i)
    bytes[1] = 0
    const lines = hexDump(bytes).split("\n")
    expect(lines).toHaveLength(2)
    expect(lines[0].startsWith("00000000  41 00 43")).toBe(true)
    expect(lines[0].endsWith("A.CDEFGHIJKLMNOP")).toBe(true)
    expect(lines[1].startsWith("00000010  51 52")).toBe(true)
  })
})

describe("payloadView", () => {
  it("is empty for an empty payload", () => {
    expect(payloadView(message({})).kind).toBe("empty")
  })

  it("shows plain UTF-8 as text without any hint", () => {
    const view = payloadView(message({ payload: base64("21.5 °C") }))
    expect(view).toEqual({ kind: "text", text: "21.5 °C", json: false })
  })

  it("indents JSON", () => {
    const view = payloadView(
      message({
        payload: base64('{"temp":21.5}'),
        contentType: "application/json",
      })
    )
    expect(view).toEqual({
      kind: "text",
      text: '{\n  "temp": 21.5\n}',
      json: true,
    })
  })

  it("leaves cut JSON as it came", () => {
    const view = payloadView(
      message({ payload: base64('{"temp":21'), truncated: true })
    )
    expect(view).toEqual({ kind: "text", text: '{"temp":21', json: false })
  })

  it("shows bytes that are not UTF-8 as hex", () => {
    const view = payloadView(
      message({ payload: base64(new Uint8Array([0xff, 0xfe, 0x00])) })
    )
    expect(view.kind).toBe("binary")
  })

  it("shows UTF-8 with control characters as hex unless declared text", () => {
    const raw = base64(new Uint8Array([0x41, 0x01, 0x42]))
    expect(payloadView(message({ payload: raw })).kind).toBe("binary")
    expect(payloadView(message({ payload: raw, payloadFormat: 1 })).kind).toBe(
      "text"
    )
    expect(
      payloadView(message({ payload: raw, contentType: "text/plain" })).kind
    ).toBe("text")
  })

  it("finds a character boundary in a payload cut mid-character", () => {
    // "é" is two bytes; the cut kept only the first.
    const bytes = new Uint8Array([0x61, 0xc3])
    const view = payloadView(
      message({ payload: base64(bytes), truncated: true })
    )
    expect(view).toEqual({ kind: "text", text: "a", json: false })
  })
})
