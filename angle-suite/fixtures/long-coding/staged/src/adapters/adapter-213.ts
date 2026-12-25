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
  adapterId: "adapter-213",
  endpoint: "https://ingest.example.invalid/billcycle-213/subscriptions",
  sourceSlug: "billcycle-213",
  batchSize: 80,
  maxAttempts: 3,
  region: "us-billing",
  ownerTeam: "plans",
};

const ATTRIBUTE_KEY_LIMIT213 = 72;
const ATTRIBUTE_VALUE_LIMIT213 = 512;

function readText213(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt213(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum213(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso213(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs213(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT213) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT213) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function checksum213(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("subscriptionBatchKey contains an unsupported character");
    total += code * ((pos % 5) + 1);
  }
  return total % 89;
}

function validateSubscriptionBatchKeyChecksum(value: string): void {
  if (!new RegExp("^[A-Z0-9]{3,10}-[0-9]{2}$").test(value)) {
    throw new RangeError("subscriptionBatchKey is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum213(payload!) !== Number(digits)) {
    throw new RangeError("subscriptionBatchKey checksum check failed (expected modulus 89)");
  }
}

export function mergeSubscriptionConfig213(partial: Partial<SubscriptionConfig>): SubscriptionConfig {
  return { ...defaultSubscriptionConfig, ...partial };
}

export function normalizeSubscription(raw: RawSubscription): SubscriptionRecord {
  const externalId = readText213(raw.externalId, "externalId");
  const accountId = readText213(raw.accountId, "accountId");
  const planCode = readText213(raw.planCode, "planCode");
  const seats = readInt213(raw.seats, "seats");
  const billingPeriod = readText213(raw.billingPeriod, "billingPeriod");
  const startsAt = readIso213(raw.startsAt, "startsAt");
  const renewsAt = readIso213(raw.renewsAt, "renewsAt");
  const trialDays = readInt213(raw.trialDays, "trialDays");
  const currency = readText213(raw.currency, "currency");
  const subscriptionReference = readText213(raw.subscriptionReference, "subscriptionReference");
  const subscriptionSequence = readInt213(raw.subscriptionSequence, "subscriptionSequence");
  const subscriptionWindowDays = readInt213(raw.subscriptionWindowDays, "subscriptionWindowDays");
  const subscriptionUpdatedAt = readIso213(raw.subscriptionUpdatedAt, "subscriptionUpdatedAt");
  const subscriptionNote = readText213(raw.subscriptionNote, "subscriptionNote");
  const subscriptionOwnerTeam = readText213(raw.subscriptionOwnerTeam, "subscriptionOwnerTeam");
  const subscriptionPriority = readInt213(raw.subscriptionPriority, "subscriptionPriority");
  const subscriptionCorrelationId = readText213(raw.subscriptionCorrelationId, "subscriptionCorrelationId");
  const subscriptionBatchKey = readText213(raw.subscriptionBatchKey, "subscriptionBatchKey");
  const subscriptionRevision = readInt213(raw.subscriptionRevision, "subscriptionRevision");
  const subscriptionCreatedAt = readIso213(raw.subscriptionCreatedAt, "subscriptionCreatedAt");
  const subscriptionClosedAt = readIso213(raw.subscriptionClosedAt, "subscriptionClosedAt");
  const subscriptionRegionCode = readText213(raw.subscriptionRegionCode, "subscriptionRegionCode");
  const subscriptionAttemptBudget = readInt213(raw.subscriptionAttemptBudget, "subscriptionAttemptBudget");
  const subscriptionChecksumSeed = readInt213(raw.subscriptionChecksumSeed, "subscriptionChecksumSeed");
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
    attributes: cleanAttrs213(raw.attributes),
  };
}

export function validateSubscription(record: SubscriptionRecord): void {
  validateSubscriptionBatchKeyChecksum(record.subscriptionBatchKey);
  if (record.subscriptionBatchKey.length < 5) throw new RangeError("subscriptionBatchKey is too short for checksum verification");
}

export function retryPolicyForSubscription(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultSubscriptionConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
    maxMs: overrides.maxMs ?? 1800,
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
