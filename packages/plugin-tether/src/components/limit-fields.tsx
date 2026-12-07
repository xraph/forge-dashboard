import { Field } from "@forge-go/dashboard-kit/components/field"
import { Input } from "@forge-go/dashboard-kit/components/input"
import { Label } from "@forge-go/dashboard-kit/components/label"
import type { Limits } from "../types"

/** The limit inputs as typed: a string per limit, empty for 0. */
export type LimitInputs = Record<keyof Limits, string>

export const LIMIT_FIELDS: {
  key: keyof Limits
  label: string
  whole: boolean
}[] = [
  { key: "maxConnections", label: "Max connections", whole: true },
  { key: "messagesPerSecond", label: "Messages per second", whole: false },
  { key: "burst", label: "Burst", whole: true },
  {
    key: "maxSessionExpirySeconds",
    label: "Max session expiry (seconds)",
    whole: true,
  },
  { key: "maxSessions", label: "Max sessions", whole: true },
]

export const NO_LIMITS: Limits = {
  maxConnections: 0,
  messagesPerSecond: 0,
  burst: 0,
  maxSessionExpirySeconds: 0,
  maxSessions: 0,
}

/** What the inputs start as for `limits`: a 0 is an empty input. */
export function limitInputs(limits: Limits = NO_LIMITS): LimitInputs {
  const out = {} as LimitInputs
  for (const field of LIMIT_FIELDS) {
    const n = limits[field.key]
    out[field.key] = n === 0 ? "" : String(n)
  }
  return out
}

/**
 * Reads the limit inputs. Empty is 0, which the broker takes as its default.
 * Returns every limit and whether any is above 0, or the first thing wrong,
 * named after its field.
 */
export function readLimits(
  raw: LimitInputs
): { limits: Limits; any: boolean } | { problem: string } {
  const limits: Limits = { ...NO_LIMITS }
  let any = false
  for (const field of LIMIT_FIELDS) {
    const text = raw[field.key].trim()
    if (text === "") continue
    const n = Number(text)
    if (!Number.isFinite(n) || n < 0) {
      return { problem: `${field.label} must be zero or more.` }
    }
    if (field.whole && !Number.isInteger(n)) {
      return { problem: `${field.label} must be a whole number.` }
    }
    limits[field.key] = n
    if (n > 0) any = true
  }
  return { limits, any }
}

/** The five limit inputs in a two-column grid. */
export function LimitFields({
  idPrefix,
  values,
  onChange,
}: {
  idPrefix: string
  values: LimitInputs
  onChange: (next: LimitInputs) => void
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {LIMIT_FIELDS.map((field) => (
        <Field key={field.key}>
          <Label htmlFor={`${idPrefix}-${field.key}`}>{field.label}</Label>
          <Input
            id={`${idPrefix}-${field.key}`}
            type="number"
            min={0}
            step={field.whole ? 1 : "any"}
            value={values[field.key]}
            onChange={(e) =>
              onChange({ ...values, [field.key]: e.target.value })
            }
          />
        </Field>
      ))}
    </div>
  )
}
