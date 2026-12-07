import type {
  BrokerNode,
  Client,
  Device,
  Quota,
  Rates,
  Role,
  Subscription,
} from "../src/types"

export const TENANT_ID = "ttnt_01acme"

export function device(over: Partial<Device> = {}): Device {
  return {
    id: "tdev_01thermo",
    tenantId: TENANT_ID,
    name: "Thermostat",
    keyId: "akey_01thermo",
    roles: ["sensor"],
    createdAt: "2026-10-01T09:00:00Z",
    updatedAt: "2026-10-01T09:00:00Z",
    ...over,
  }
}

export const THERMO = device()
export const GATE = device({
  id: "tdev_02gate",
  name: "Gate controller",
  keyId: "akey_02gate",
  clientId: "gate-1",
  roles: [],
})

export function devices(...items: Device[]) {
  return { items, limit: 100, offset: 0 }
}

export function role(over: Partial<Role> = {}): Role {
  return {
    slug: "reader",
    name: "Reader",
    publish: [],
    subscribe: ["broadcast/#"],
    ...over,
  }
}

export const READER = role()
export const SENSOR = role({
  slug: "sensor",
  name: "Sensor",
  parentSlug: "reader",
  publish: ["devices/%c/up"],
  subscribe: ["devices/%c/down"],
})

export function roles(...items: Role[]) {
  return { items }
}

export function client(over: Partial<Client> = {}): Client {
  return {
    clientId: "thermo-1",
    username: "akey_01thermo",
    deviceId: "tdev_01thermo",
    remote: "10.0.0.7:51234",
    connected: true,
    protocolVersion: 5,
    subscriptions: ["devices/thermo-1/down"],
    connectedAt: "2026-10-22T08:00:00Z",
    sessionExpirySeconds: 3600,
    ...over,
  }
}

export const ONLINE = client()
export const OFFLINE = client({
  clientId: "gate-1",
  username: "akey_02gate",
  deviceId: "tdev_02gate",
  remote: undefined,
  connected: false,
  protocolVersion: 4,
  subscriptions: [],
  connectedAt: undefined,
  sessionExpirySeconds: 0,
})

export function clients(...items: Client[]) {
  return { items }
}

export const ACK = { ok: true }

export const PASSWORD = "tdk_live_s3cr3t-value-0123456789"

export function credentials(d: Device = THERMO) {
  return { device: d, username: d.keyId, password: PASSWORD }
}

export function subscription(over: Partial<Subscription> = {}): Subscription {
  return {
    clientId: "thermo-1",
    filter: "devices/thermo-1/down",
    qos: 1,
    noLocal: false,
    retainAsPublished: false,
    retainHandling: 0,
    connected: true,
    ...over,
  }
}

export function subscriptions(...items: Subscription[]) {
  return { items }
}

export function quota(over: Partial<Quota> = {}): Quota {
  return {
    tenantId: TENANT_ID,
    nodeId: "node-a",
    limits: {
      maxConnections: 100,
      messagesPerSecond: 50,
      burst: 0,
      maxSessionExpirySeconds: 0,
      maxSessions: 200,
    },
    burst: 50,
    sessionExpirySeconds: 604_800,
    connections: 85,
    sessions: 40,
    messagesInPerSec: 12.5,
    share: 1,
    ...over,
  }
}

export function rates(over: Partial<Rates> = {}): Rates {
  return {
    scope: "tenant",
    tenantId: TENANT_ID,
    at: "2026-10-22T08:00:00Z",
    messagesInPerSec: 12.5,
    messagesOutPerSec: 30,
    bytesInPerSec: 2048,
    bytesOutPerSec: 512,
    ...over,
  }
}

export function node(over: Partial<BrokerNode> = {}): BrokerNode {
  return {
    nodeId: "node-a",
    self: true,
    startedAt: "2026-10-20T08:00:00Z",
    at: "2026-10-22T08:00:00Z",
    connections: 1234,
    messagesIn: 1_000_000,
    messagesOut: 2_000_000,
    bytesIn: 10_000_000,
    bytesOut: 20_000_000,
    connectionSeconds: 99_000,
    rates: {
      messagesInPerSec: 40,
      messagesOutPerSec: 80.5,
      bytesInPerSec: 4096,
      bytesOutPerSec: 1536,
    },
    ...over,
  }
}

/** UTF-8 text as the base64 Go's JSON makes of []byte. */
export function base64(text: string | Uint8Array): string {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text
  return btoa(String.fromCharCode(...bytes))
}
