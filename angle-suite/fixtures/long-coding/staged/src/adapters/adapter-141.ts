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
  readonly idempotencyKey?: string;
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
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultSubscriptionConfig: SubscriptionConfig = {
  adapterId: "adapter-141",
  endpoint: "https://ingest.example.invalid/recurra-141/subscriptions",
  sourceSlug: "recurra-141",
  batchSize: 25,
  maxAttempts: 5,
  region: "apac-billing",
  ownerTeam: "billing-core",
};

const ATTRIBUTE_KEY_LIMIT141 = 48;
const ATTRIBUTE_VALUE_LIMIT141 = 384;

function readText141(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt141(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum141(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso141(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs141(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT141) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT141) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey141(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes(":")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeSubscription141(records: readonly RawSubscription[]): RawSubscription[] {
  const seen = new Set<string>();
  const unique: RawSubscription[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey141(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function isRetryableSubscription141(job: Job<SubscriptionRecord>): boolean {
  return job.attempt < retryPolicyForSubscription().maxAttempts && job.attempt >= 1;
}

export function normalizeSubscription(raw: RawSubscription): SubscriptionRecord {
  const externalId = readText141(raw.externalId, "externalId");
  const accountId = readText141(raw.accountId, "accountId");
  const planCode = readText141(raw.planCode, "planCode");
  const seats = readInt141(raw.seats, "seats");
  const billingPeriod = readText141(raw.billingPeriod, "billingPeriod");
  const startsAt = readIso141(raw.startsAt, "startsAt");
  const renewsAt = readIso141(raw.renewsAt, "renewsAt");
  const trialDays = readInt141(raw.trialDays, "trialDays");
  const currency = readText141(raw.currency, "currency");
  const subscriptionReference = readText141(raw.subscriptionReference, "subscriptionReference");
  const subscriptionSequence = readInt141(raw.subscriptionSequence, "subscriptionSequence");
  const subscriptionWindowDays = readInt141(raw.subscriptionWindowDays, "subscriptionWindowDays");
  const subscriptionUpdatedAt = readIso141(raw.subscriptionUpdatedAt, "subscriptionUpdatedAt");
  const subscriptionNote = readText141(raw.subscriptionNote, "subscriptionNote");
  const subscriptionOwnerTeam = readText141(raw.subscriptionOwnerTeam, "subscriptionOwnerTeam");
  const subscriptionPriority = readInt141(raw.subscriptionPriority, "subscriptionPriority");
  const subscriptionCorrelationId = readText141(raw.subscriptionCorrelationId, "subscriptionCorrelationId");
  const subscriptionBatchKey = readText141(raw.subscriptionBatchKey, "subscriptionBatchKey");
  const subscriptionRevision = readInt141(raw.subscriptionRevision, "subscriptionRevision");
  const subscriptionCreatedAt = readIso141(raw.subscriptionCreatedAt, "subscriptionCreatedAt");
  const subscriptionClosedAt = readIso141(raw.subscriptionClosedAt, "subscriptionClosedAt");
  const subscriptionRegionCode = readText141(raw.subscriptionRegionCode, "subscriptionRegionCode");
  const subscriptionAttemptBudget = readInt141(raw.subscriptionAttemptBudget, "subscriptionAttemptBudget");
  const subscriptionChecksumSeed = readInt141(raw.subscriptionChecksumSeed, "subscriptionChecksumSeed");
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
    idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey141(raw.idempotencyKey),
    attributes: cleanAttrs141(raw.attributes),
  };
}

export function validateSubscription(record: SubscriptionRecord): void {
  const dedupeKey = requireIdempotencyKey141(record.idempotencyKey ?? undefined);
  if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
}

export function retryPolicyForSubscription(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultSubscriptionConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 75,
    maxMs: overrides.maxMs ?? 3200,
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
