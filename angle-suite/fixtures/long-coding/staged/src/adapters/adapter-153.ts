import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface SubscriptionConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawSubscription {
  readonly externalId: string;
  readonly accountId: string;
  readonly planCode: string;
  readonly seats: number;
  readonly billingPeriod: string;
  readonly startsAt: string;
  readonly renewsAt: string;
  readonly trialDays: number;
  readonly currency: string;
  readonly subscriptionReference: string;
  readonly subscriptionSequence: number;
  readonly subscriptionWindowDays: number;
  readonly subscriptionUpdatedAt: string;
  readonly subscriptionNote: string;
  readonly subscriptionOwnerTeam: string;
  readonly subscriptionPriority: number;
  readonly subscriptionCorrelationId: string;
  readonly subscriptionBatchKey: string;
  readonly subscriptionRevision: number;
  readonly subscriptionCreatedAt: string;
  readonly subscriptionClosedAt: string;
  readonly subscriptionRegionCode: string;
  readonly subscriptionAttemptBudget: number;
  readonly subscriptionChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface SubscriptionRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly accountId: string;
  readonly planCode: string;
  readonly seats: number;
  readonly billingPeriod: string;
  readonly startsAt: string;
  readonly renewsAt: string;
  readonly trialDays: number;
  readonly currency: string;
  readonly subscriptionReference: string;
  readonly subscriptionSequence: number;
  readonly subscriptionWindowDays: number;
  readonly subscriptionUpdatedAt: string;
  readonly subscriptionNote: string;
  readonly subscriptionOwnerTeam: string;
  readonly subscriptionPriority: number;
  readonly subscriptionCorrelationId: string;
  readonly subscriptionBatchKey: string;
  readonly subscriptionRevision: number;
  readonly subscriptionCreatedAt: string;
  readonly subscriptionClosedAt: string;
  readonly subscriptionRegionCode: string;
  readonly subscriptionAttemptBudget: number;
  readonly subscriptionChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultSubscriptionConfig: SubscriptionConfig = {
  adapterId: "adapter-153",
  endpoint: "https://ingest.example.invalid/seatline-153/subscriptions",
  sourceSlug: "seatline-153",
  batchSize: 120,
  maxAttempts: 2,
  region: "us-billing",
  ownerTeam: "growth",
};

const ATTRIBUTE_KEY_LIMIT153 = 72;
const ATTRIBUTE_VALUE_LIMIT153 = 384;

function readText153(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt153(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum153(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso153(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs153(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT153) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT153) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_SUBSCRIPTIONOWNERTEAM_153: ReadonlySet<string> = new Set(["starter","business","enterprise","team"]);
function isAllowedSubscriptionOwnerTeam(value: string): boolean {
  return ALLOWED_SUBSCRIPTIONOWNERTEAM_153.has(value.toUpperCase());
}

export function isRetryableSubscription153(job: Job<SubscriptionRecord>): boolean {
  return job.attempt < retryPolicyForSubscription().maxAttempts && job.attempt >= 1;
}

export function normalizeSubscription(raw: RawSubscription): SubscriptionRecord {
  const externalId = readText153(raw.externalId, "externalId");
  const accountId = readText153(raw.accountId, "accountId");
  const planCode = readText153(raw.planCode, "planCode");
  const seats = readInt153(raw.seats, "seats");
  const billingPeriod = readText153(raw.billingPeriod, "billingPeriod");
  const startsAt = readIso153(raw.startsAt, "startsAt");
  const renewsAt = readIso153(raw.renewsAt, "renewsAt");
  const trialDays = readInt153(raw.trialDays, "trialDays");
  const currency = readText153(raw.currency, "currency");
  const subscriptionReference = readText153(raw.subscriptionReference, "subscriptionReference");
  const subscriptionSequence = readInt153(raw.subscriptionSequence, "subscriptionSequence");
  const subscriptionWindowDays = readInt153(raw.subscriptionWindowDays, "subscriptionWindowDays");
  const subscriptionUpdatedAt = readIso153(raw.subscriptionUpdatedAt, "subscriptionUpdatedAt");
  const subscriptionNote = readText153(raw.subscriptionNote, "subscriptionNote");
  const subscriptionOwnerTeam = readText153(raw.subscriptionOwnerTeam, "subscriptionOwnerTeam");
  const subscriptionPriority = readInt153(raw.subscriptionPriority, "subscriptionPriority");
  const subscriptionCorrelationId = readText153(raw.subscriptionCorrelationId, "subscriptionCorrelationId");
  const subscriptionBatchKey = readText153(raw.subscriptionBatchKey, "subscriptionBatchKey");
  const subscriptionRevision = readInt153(raw.subscriptionRevision, "subscriptionRevision");
  const subscriptionCreatedAt = readIso153(raw.subscriptionCreatedAt, "subscriptionCreatedAt");
  const subscriptionClosedAt = readIso153(raw.subscriptionClosedAt, "subscriptionClosedAt");
  const subscriptionRegionCode = readText153(raw.subscriptionRegionCode, "subscriptionRegionCode");
  const subscriptionAttemptBudget = readInt153(raw.subscriptionAttemptBudget, "subscriptionAttemptBudget");
  const subscriptionChecksumSeed = readInt153(raw.subscriptionChecksumSeed, "subscriptionChecksumSeed");
  return {
    adapterId: defaultSubscriptionConfig.adapterId,
    externalId,
    accountId: accountId,
    planCode: planCode,
    seats: seats,
    billingPeriod: billingPeriod,
    startsAt: startsAt,
    renewsAt: renewsAt,
    trialDays: trialDays,
    currency: currency,
    subscriptionReference: subscriptionReference,
    subscriptionSequence: subscriptionSequence,
    subscriptionWindowDays: subscriptionWindowDays,
    subscriptionUpdatedAt: subscriptionUpdatedAt,
    subscriptionNote: subscriptionNote,
    subscriptionOwnerTeam: subscriptionOwnerTeam,
    subscriptionPriority: subscriptionPriority,
    subscriptionCorrelationId: subscriptionCorrelationId,
    subscriptionBatchKey: subscriptionBatchKey,
    subscriptionRevision: subscriptionRevision,
    subscriptionCreatedAt: subscriptionCreatedAt,
    subscriptionClosedAt: subscriptionClosedAt,
    subscriptionRegionCode: subscriptionRegionCode,
    subscriptionAttemptBudget: subscriptionAttemptBudget,
    subscriptionChecksumSeed: subscriptionChecksumSeed,
    attributes: cleanAttrs153(raw.attributes),
  };
}

export function validateSubscription(record: SubscriptionRecord): void {
  if (!isAllowedSubscriptionOwnerTeam(record.subscriptionOwnerTeam)) {
    throw new RangeError("subscriptionOwnerTeam value is not in the supported allowlist: starter, business, enterprise, team");
  }
}

export function retryPolicyForSubscription(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultSubscriptionConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 50,
    maxMs: overrides.maxMs ?? 7500,
  };
}

export function scheduleSubscriptionRetry(job: Job<SubscriptionRecord>, policy: RetryPolicy, now: number): number | null {
  return nextRunAt(job, policy, now);
}

export function serializeSubscription(job: Job<SubscriptionRecord>): string {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `accountId=${encodeURIComponent(String(record.accountId))}`,
    `planCode=${encodeURIComponent(String(record.planCode))}`,
    `seats=${encodeURIComponent(String(record.seats))}`,
    `billingPeriod=${encodeURIComponent(String(record.billingPeriod))}`,
    `startsAt=${encodeURIComponent(String(record.startsAt))}`,
    `renewsAt=${encodeURIComponent(String(record.renewsAt))}`,
    `trialDays=${encodeURIComponent(String(record.trialDays))}`,
    `currency=${encodeURIComponent(String(record.currency))}`,
    `subscriptionReference=${encodeURIComponent(String(record.subscriptionReference))}`,
    `subscriptionSequence=${encodeURIComponent(String(record.subscriptionSequence))}`,
    `subscriptionWindowDays=${encodeURIComponent(String(record.subscriptionWindowDays))}`,
    `subscriptionUpdatedAt=${encodeURIComponent(String(record.subscriptionUpdatedAt))}`,
    `subscriptionNote=${encodeURIComponent(String(record.subscriptionNote))}`,
    `subscriptionOwnerTeam=${encodeURIComponent(String(record.subscriptionOwnerTeam))}`,
    `subscriptionPriority=${encodeURIComponent(String(record.subscriptionPriority))}`,
    `subscriptionCorrelationId=${encodeURIComponent(String(record.subscriptionCorrelationId))}`,
    `subscriptionBatchKey=${encodeURIComponent(String(record.subscriptionBatchKey))}`,
    `subscriptionRevision=${encodeURIComponent(String(record.subscriptionRevision))}`,
    `subscriptionCreatedAt=${encodeURIComponent(String(record.subscriptionCreatedAt))}`,
    `subscriptionClosedAt=${encodeURIComponent(String(record.subscriptionClosedAt))}`,
    `subscriptionRegionCode=${encodeURIComponent(String(record.subscriptionRegionCode))}`,
    `subscriptionAttemptBudget=${encodeURIComponent(String(record.subscriptionAttemptBudget))}`,
    `subscriptionChecksumSeed=${encodeURIComponent(String(record.subscriptionChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
}
