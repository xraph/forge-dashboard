import type { Limits, Tenant } from "./types"

const COUNT = new Intl.NumberFormat("en-US")

/** 1234567 as "1,234,567". */
export function formatCount(n: number): string {
  return COUNT.format(n)
}

const UNITS: [string, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
]

/**
 * A span of seconds in the largest unit that divides it evenly: 86400 is "1
 * day", 5400 is "90 minutes", 45 is "45 seconds". Never a fraction, so what is
 * shown is exactly what is stored.
 */
export function formatSeconds(seconds: number): string {
  for (const [unit, size] of UNITS) {
    if (seconds >= size && seconds % size === 0) {
      const n = seconds / size
      return `${formatCount(n)} ${unit}${n === 1 ? "" : "s"}`
    }
  }
  return `${formatCount(seconds)} second${seconds === 1 ? "" : "s"}`
}

/** The scope-relative path of a tenant's page. */
export function tenantPath(id: string): string {
  return `/tenants/${encodeURIComponent(id)}`
}

/** What names a tenant to an operator: its name, else its external ID. */
export function tenantLabel(tenant: Pick<Tenant, "name" | "externalId">) {
  return tenant.name.trim() === "" ? tenant.externalId : tenant.name
}

/**
 * The limits a tenant has set, as one line. Null when every limit is 0, which
 * the broker reads as its default (or unlimited), so the caller can say that
 * instead of printing four zeros.
 */
export function limitsSummary(limits: Limits): string | null {
  const parts: string[] = []
  if (limits.maxConnections > 0) {
    parts.push(`${formatCount(limits.maxConnections)} connections`)
  }
  if (limits.messagesPerSecond > 0) {
    parts.push(`${formatCount(limits.messagesPerSecond)} msg/s`)
  }
  if (limits.burst > 0) parts.push(`burst ${formatCount(limits.burst)}`)
  if (limits.maxSessionExpirySeconds > 0) {
    parts.push(
      `${formatSeconds(limits.maxSessionExpirySeconds)} session expiry`
    )
  }
  if (limits.maxSessions > 0) {
    parts.push(`${formatCount(limits.maxSessions)} sessions`)
  }
  return parts.length === 0 ? null : parts.join(", ")
}

/** The scope-relative path of a device's page. */
export function devicePath(tenantId: string, deviceId: string): string {
  return `${tenantPath(tenantId)}/devices/${encodeURIComponent(deviceId)}`
}

/**
 * Where this device's keysmith key is. Absolute on purpose: a path starting
 * with the scope sigil is passed through by `PluginLink`, which is how a page
 * links into another plugin. Keysmith mounts at "/@keysmith" and routes its key
 * page at "/keys/:id".
 */
export function keysmithKeyPath(keyId: string): string {
  return `/@keysmith/keys/${encodeURIComponent(keyId)}`
}

/**
 * The warden subject a device's key is granted its roles as: warden's
 * `api_key` subject kind and the key ID. Warden mounts at "/@warden" and routes
 * "/subjects/:kind/:id".
 */
export function wardenSubjectPath(keyId: string): string {
  return `/@warden/subjects/api_key/${encodeURIComponent(keyId)}`
}

/**
 * A per-second rate. Under ten it keeps one decimal, so a trickle of 0.5
 * messages a second does not read as none; above that, whole numbers.
 */
export function formatRate(n: number): string {
  if (n === 0) return "0"
  if (n < 10) return n.toFixed(1)
  return formatCount(Math.round(n))
}

const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"]

/** 1536 as "1.5 KiB". Binary units, like the broker's own limits. */
export function formatBytes(n: number): string {
  let value = n
  let unit = 0
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  if (unit === 0) return `${formatCount(Math.round(value))} B`
  const shown = value < 10 ? value.toFixed(1) : formatCount(Math.round(value))
  return `${shown} ${BYTE_UNITS[unit]}`
}

/** A byte rate: "1.5 KiB/s". */
export function formatByteRate(n: number): string {
  return `${formatBytes(n)}/s`
}

/**
 * How long ago `since` was, in its two largest units: "3 days 4 hours",
 * "12 minutes". Under a minute is "under a minute"; a time in the future (a
 * node whose clock is ahead) is too.
 */
export function formatUptime(since: string, now: number = Date.now()): string {
  const seconds = Math.floor((now - Date.parse(since)) / 1000)
  if (!Number.isFinite(seconds) || seconds < 60) return "under a minute"
  const parts: string[] = []
  let rest = seconds
  for (const [unit, size] of UNITS) {
    const n = Math.floor(rest / size)
    if (n > 0) {
      parts.push(`${formatCount(n)} ${unit}${n === 1 ? "" : "s"}`)
      rest -= n * size
    }
    if (parts.length === 2) break
  }
  return parts.join(" ")
}
