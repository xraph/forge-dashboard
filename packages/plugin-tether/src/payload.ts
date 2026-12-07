import type { RetainedMessage } from "./types"

/** Base64 (what Go's JSON makes of []byte) to bytes. */
export function decodeBase64(b64: string): Uint8Array {
  const raw = atob(b64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Whether the publisher said the payload is text. */
function declaredText(
  m: Pick<RetainedMessage, "contentType" | "payloadFormat">
) {
  if (m.payloadFormat === 1) return true
  const type = (m.contentType ?? "").toLowerCase()
  return type.startsWith("text/") || isJSONType(type)
}

function isJSONType(type: string): boolean {
  return type === "application/json" || type.endsWith("+json")
}

// Control characters other than tab, line feed and carriage return.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

/**
 * The bytes as UTF-8 text, or null when they are not. A payload cut at 64 KiB
 * may end inside a character, so the last three bytes may be dropped to find
 * a boundary before calling it binary.
 */
function utf8(bytes: Uint8Array, cut: boolean): string | null {
  const decoder = new TextDecoder("utf-8", { fatal: true })
  const tries = cut ? 4 : 1
  for (let drop = 0; drop < tries && drop < bytes.length; drop++) {
    try {
      return decoder.decode(bytes.subarray(0, bytes.length - drop))
    } catch {
      // Not UTF-8 at this length; a truncated payload tries a shorter one.
    }
  }
  return null
}

/** Offset, sixteen bytes in hex, and their printable ASCII, per line. */
export function hexDump(bytes: Uint8Array): string {
  const lines: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 16) {
    const row = bytes.subarray(offset, offset + 16)
    const hex = Array.from(row, (b) => b.toString(16).padStart(2, "0"))
      .join(" ")
      .padEnd(47, " ")
    const ascii = Array.from(row, (b) =>
      b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : "."
    ).join("")
    lines.push(`${offset.toString(16).padStart(8, "0")}  ${hex}  ${ascii}`)
  }
  return lines.join("\n")
}

export type PayloadView =
  | { kind: "empty" }
  | { kind: "text"; text: string; json: boolean }
  | { kind: "binary"; hex: string }

/**
 * How to show a retained payload. Text when the publisher declared it (the
 * MQTT 5 payload format indicator, or a text or JSON content type) or when it
 * decodes as UTF-8 with no control characters; a hex dump otherwise. JSON is
 * indented when it parses whole, which a cut payload does not.
 */
export function payloadView(m: RetainedMessage): PayloadView {
  const bytes = decodeBase64(m.payload)
  if (bytes.length === 0) return { kind: "empty" }
  const text = utf8(bytes, m.truncated)
  if (text !== null && (declaredText(m) || !CONTROL.test(text))) {
    const type = (m.contentType ?? "").toLowerCase()
    const looksJSON = isJSONType(type) || /^\s*[[{]/.test(text)
    if (looksJSON && !m.truncated) {
      try {
        return {
          kind: "text",
          text: JSON.stringify(JSON.parse(text), null, 2),
          json: true,
        }
      } catch {
        // Not JSON after all: shown as it came.
      }
    }
    return { kind: "text", text, json: false }
  }
  return { kind: "binary", hex: hexDump(bytes) }
}
