import { describe, expect, it } from "vitest"
import {
  formatByteRate,
  formatBytes,
  formatRate,
  formatUptime,
} from "../src/format"

describe("formatRate", () => {
  it("keeps one decimal under ten and none above", () => {
    expect(formatRate(0)).toBe("0")
    expect(formatRate(0.5)).toBe("0.5")
    expect(formatRate(9.94)).toBe("9.9")
    expect(formatRate(12.5)).toBe("13")
    expect(formatRate(12_345.4)).toBe("12,345")
  })
})

describe("formatBytes", () => {
  it("uses binary units", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(1023)).toBe("1,023 B")
    expect(formatBytes(1536)).toBe("1.5 KiB")
    expect(formatBytes(64 * 1024)).toBe("64 KiB")
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MiB")
    expect(formatByteRate(2048)).toBe("2.0 KiB/s")
  })
})

describe("formatUptime", () => {
  const now = Date.parse("2026-10-22T08:00:00Z")

  it("names the two largest units", () => {
    expect(formatUptime("2026-10-19T04:00:00Z", now)).toBe("3 days 4 hours")
    expect(formatUptime("2026-10-22T07:48:00Z", now)).toBe("12 minutes")
    expect(formatUptime("2026-10-22T06:59:00Z", now)).toBe("1 hour 1 minute")
  })

  it("says under a minute for a fresh start or a clock ahead of ours", () => {
    expect(formatUptime("2026-10-22T07:59:30Z", now)).toBe("under a minute")
    expect(formatUptime("2026-10-22T08:05:00Z", now)).toBe("under a minute")
  })
})
