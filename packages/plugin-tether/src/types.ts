/**
 * The wire shapes of Tether's dashboard contract, mirrored from
 * `extension/contract/types.go` in the tether repo (and its llm.txt). Field
 * names are the Go JSON tags, camelCase. Times are RFC 3339 strings.
 *
 * Every intent this package reads or sends is typed here, in one file.
 */

/**
 * `session.info`: whether the signed-in user is an operator (every tenant, and
 * tenant management) or a tenant user confined to `tenantId`. An operator's
 * `tenantId` is there only when their session names a tenant too.
 */
export interface SessionInfo {
  operator: boolean
  tenantId?: string
}

/** A tenant's limits. Every number is 0 for "default or unlimited". */
export interface Limits {
  maxConnections: number
  messagesPerSecond: number
  burst: number
  maxSessionExpirySeconds: number
  /**
   * Open connections plus the sessions persistent clients left behind. A
   * client coming back to its own session is never refused by it.
   */
  maxSessions: number
}

export interface Tenant {
  /** `ttnt_...` */
  id: string
  appId: string
  externalId: string
  name: string
  enabled: boolean
  limits: Limits
  createdAt: string
  updatedAt: string
}

export interface Device {
  /** `tdev_...` */
  id: string
  tenantId: string
  name: string
  /** The keysmith key ID, `akey_...`, which is also the MQTT username. */
  keyId: string
  clientId?: string
  roles: string[]
  metadata?: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

/** What `devices.provision` and `devices.rotate` answer, once. */
export interface Credentials {
  device: Device
  username: string
  password: string
}

export interface Client {
  clientId: string
  username?: string
  deviceId?: string
  remote?: string
  connected: boolean
  protocolVersion: 4 | 5
  subscriptions: string[]
  connectedAt?: string
  sessionExpirySeconds: number
}

export interface Retained {
  topic: string
  size: number
  qos: number
}

/**
 * One subscription of one of a tenant's sessions (`subscriptions.list`). The
 * filter is the one the device sent, without the tenant; a shared
 * subscription keeps its `$share/<group>/` prefix. The MQTT 5 options are all
 * zero for a 3.1.1 session.
 */
export interface Subscription {
  clientId: string
  filter: string
  qos: number
  noLocal: boolean
  retainAsPublished: boolean
  /** 0 sends retained messages on subscribe, 1 only on a new one, 2 never. */
  retainHandling: number
  /** The MQTT 5 subscription identifier. Absent for none. */
  identifier?: number
  /** An open connection on this node or, in a cell, on another one. */
  connected: boolean
}

/**
 * `retained.get`: one retained message with the head of its payload. `size`
 * is the whole payload; `payload` is base64 of at most its first 64 KiB, and
 * `truncated` says when there is more.
 */
export interface RetainedMessage {
  topic: string
  qos: number
  size: number
  payload: string
  truncated: boolean
  contentType?: string
  /** The MQTT 5 payload format indicator: 1 says the payload is UTF-8. */
  payloadFormat?: number
}

/** Per-second rates of traffic, from two samples one load interval apart. */
export interface RateFigures {
  messagesInPerSec: number
  messagesOutPerSec: number
  bytesInPerSec: number
  bytesOutPerSec: number
}

/**
 * `rates.get`. With a `tenantId` it is that tenant's rates over the cell
 * (`scope: "tenant"`); an operator who names none gets every tenant's over
 * every node (`scope: "cell"`). `at` is when the answering node read them.
 */
export interface Rates extends RateFigures {
  scope: "cell" | "tenant"
  tenantId?: string
  at: string
}

/**
 * `quotas.get`: a tenant's limits next to what it uses of each, counted the
 * way the broker enforces them.
 */
export interface Quota {
  tenantId: string
  /** The node that answered. Sessions are its own. */
  nodeId: string
  limits: Limits
  /** The burst the broker applies: the limit, or one second of the rate. */
  burst: number
  /** The longest session expiry a client is granted, in seconds. */
  sessionExpirySeconds: number
  /** Over the whole cell, which is what `maxConnections` counts. */
  connections: number
  /** On the answering node only: `maxSessions` is a limit per node. */
  sessions: number
  /** Over the whole cell, against `messagesPerSecond`. */
  messagesInPerSec: number
  /** The part of the rate and burst this node may spend: 1 outside a cell. */
  share: number
}

/**
 * One node of the cell as the answering node sees it (`nodes.list`, where the
 * contract calls it Node, a name the DOM already has): itself live, every
 * other node from its latest load report. Totals count from each node's own
 * start, and `at` is the report's time on that node's clock.
 */
export interface BrokerNode {
  nodeId: string
  self: boolean
  startedAt: string
  at: string
  connections: number
  messagesIn: number
  messagesOut: number
  bytesIn: number
  bytesOut: number
  connectionSeconds: number
  rates: RateFigures
}

/**
 * `overview.stats`. Without a `tenantId` it is the node total
 * (`scope: "node"`, `tenants` is the tenant count, every other count a sum).
 * With one it is that tenant's counters on this node, with no `tenants`.
 */
export interface Stats {
  scope: "node" | "tenant"
  tenantId?: string
  tenants?: number
  connected: number
  sessions: number
  subscriptions: number
  retained: number
  messagesIn: number
  messagesOut: number
}

export interface TopicRules {
  roleSlug: string
  publish: string[]
  subscribe: string[]
}

export interface Role {
  slug: string
  name: string
  parentSlug?: string
  publish: string[]
  subscribe: string[]
}

/** `tenants.list`. A full page (`items.length === limit`) may have a next one. */
export interface TenantsList {
  items: Tenant[]
  limit: number
  offset: number
}

export interface DevicesList {
  items: Device[]
  limit: number
  offset: number
}

export interface RolesList {
  items: Role[]
}

export interface ClientsList {
  items: Client[]
}

export interface RetainedList {
  items: Retained[]
}

export interface SubscriptionsList {
  items: Subscription[]
}

/** `nodes.list`. A broker that runs alone is `clustered: false`, one row. */
export interface NodesList {
  clustered: boolean
  items: BrokerNode[]
}

/** The answer of a command that returns nothing. */
export interface Ack {
  ok: boolean
}

/** `tenants.create` input. `limits` is left off when the operator set none. */
export interface CreateTenantInput {
  appId: string
  externalId: string
  name: string
  limits?: Limits
}

/**
 * `tenants.update` input. The Go side takes pointers: a field that is absent
 * is left alone, so the toggle sends `enabled` and nothing else.
 */
export interface UpdateTenantInput {
  tenantId: string
  name?: string
  enabled?: boolean
  limits?: Limits
}
