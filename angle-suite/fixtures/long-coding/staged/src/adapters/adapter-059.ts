import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface NotificationConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawNotification {
  readonly externalId: string;
  readonly recipient: string;
  readonly templateId: string;
  readonly channel: string;
  readonly scheduledAt: string;
  readonly expiresAt: string;
  readonly priorityTier: string;
  readonly locale: string;
  readonly attemptBudget: number;
  readonly notificationReference: string;
  readonly notificationSequence: number;
  readonly notificationWindowDays: number;
  readonly notificationUpdatedAt: string;
  readonly notificationNote: string;
  readonly notificationOwnerTeam: string;
  readonly notificationPriority: number;
  readonly notificationCorrelationId: string;
  readonly notificationBatchKey: string;
  readonly notificationRevision: number;
  readonly notificationCreatedAt: string;
  readonly notificationClosedAt: string;
  readonly notificationRegionCode: string;
  readonly notificationAttemptBudget: number;
  readonly notificationChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface NotificationRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly recipient: string;
  readonly templateId: string;
  readonly channel: string;
  readonly scheduledAt: string;
  readonly expiresAt: string;
  readonly priorityTier: string;
  readonly locale: string;
  readonly attemptBudget: number;
  readonly notificationReference: string;
  readonly notificationSequence: number;
  readonly notificationWindowDays: number;
  readonly notificationUpdatedAt: string;
  readonly notificationNote: string;
  readonly notificationOwnerTeam: string;
  readonly notificationPriority: number;
  readonly notificationCorrelationId: string;
  readonly notificationBatchKey: string;
  readonly notificationRevision: number;
  readonly notificationCreatedAt: string;
  readonly notificationClosedAt: string;
  readonly notificationRegionCode: string;
  readonly notificationAttemptBudget: number;
  readonly notificationChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultNotificationConfig: NotificationConfig = {
  adapterId: "adapter-059",
  endpoint: "https://ingest.example.invalid/pingpost-059/notifications",
  sourceSlug: "pingpost-059",
  batchSize: 80,
  maxAttempts: 6,
  region: "us-messaging",
  ownerTeam: "growth",
};

const ATTRIBUTE_KEY_LIMIT59 = 72;
const ATTRIBUTE_VALUE_LIMIT59 = 512;

const readText59 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt59 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum59 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso59 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs59 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT59) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT59) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const NOTIFICATIONUPDATEDAT_WINDOW_DAYS_59 = 14;
const NOTIFICATIONUPDATEDAT_WINDOW_MS_59 = 14 * 86_400_000;

export function isRetryableNotification59(job: Job<NotificationRecord>): boolean {
  return job.attempt < retryPolicyForNotification().maxAttempts && job.attempt >= 1;
}

export const normalizeNotification = (raw: RawNotification): NotificationRecord => {
  const externalId = readText59(raw.externalId, "externalId");
  const recipient = readText59(raw.recipient, "recipient");
  const templateId = readText59(raw.templateId, "templateId");
  const channel = readText59(raw.channel, "channel");
  const scheduledAt = readIso59(raw.scheduledAt, "scheduledAt");
  const expiresAt = readIso59(raw.expiresAt, "expiresAt");
  const priorityTier = readText59(raw.priorityTier, "priorityTier");
  const locale = readText59(raw.locale, "locale");
  const attemptBudget = readInt59(raw.attemptBudget, "attemptBudget");
  const notificationReference = readText59(raw.notificationReference, "notificationReference");
  const notificationSequence = readInt59(raw.notificationSequence, "notificationSequence");
  const notificationWindowDays = readInt59(raw.notificationWindowDays, "notificationWindowDays");
  const notificationUpdatedAt = readIso59(raw.notificationUpdatedAt, "notificationUpdatedAt");
  const notificationNote = readText59(raw.notificationNote, "notificationNote");
  const notificationOwnerTeam = readText59(raw.notificationOwnerTeam, "notificationOwnerTeam");
  const notificationPriority = readInt59(raw.notificationPriority, "notificationPriority");
  const notificationCorrelationId = readText59(raw.notificationCorrelationId, "notificationCorrelationId");
  const notificationBatchKey = readText59(raw.notificationBatchKey, "notificationBatchKey");
  const notificationRevision = readInt59(raw.notificationRevision, "notificationRevision");
  const notificationCreatedAt = readIso59(raw.notificationCreatedAt, "notificationCreatedAt");
  const notificationClosedAt = readIso59(raw.notificationClosedAt, "notificationClosedAt");
  const notificationRegionCode = readText59(raw.notificationRegionCode, "notificationRegionCode");
  const notificationAttemptBudget = readInt59(raw.notificationAttemptBudget, "notificationAttemptBudget");
  const notificationChecksumSeed = readInt59(raw.notificationChecksumSeed, "notificationChecksumSeed");
  return {
    adapterId: defaultNotificationConfig.adapterId,
    externalId,
    recipient: recipient,
    templateId: templateId,
    channel: channel,
    scheduledAt: scheduledAt,
    expiresAt: expiresAt,
    priorityTier: priorityTier,
    locale: locale,
    attemptBudget: attemptBudget,
    notificationReference: notificationReference,
    notificationSequence: notificationSequence,
    notificationWindowDays: notificationWindowDays,
    notificationUpdatedAt: notificationUpdatedAt,
    notificationNote: notificationNote,
    notificationOwnerTeam: notificationOwnerTeam,
    notificationPriority: notificationPriority,
    notificationCorrelationId: notificationCorrelationId,
    notificationBatchKey: notificationBatchKey,
    notificationRevision: notificationRevision,
    notificationCreatedAt: notificationCreatedAt,
    notificationClosedAt: notificationClosedAt,
    notificationRegionCode: notificationRegionCode,
    notificationAttemptBudget: notificationAttemptBudget,
    notificationChecksumSeed: notificationChecksumSeed,
    attributes: cleanAttrs59(raw.attributes),
  };
};

export const validateNotification = (record: NotificationRecord): void => {
  const early = Date.parse(record.notificationUpdatedAt);
  const late = Date.parse(record.scheduledAt);
  if (late < early) {
    throw new RangeError("notificationUpdatedAt cannot precede scheduledAt");
  }
  if (late - early > NOTIFICATIONUPDATEDAT_WINDOW_MS_59) {
    throw new RangeError("notificationUpdatedAt falls outside the allowed window of 14 days");
  }
};

export const retryPolicyForNotification = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultNotificationConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 5000,
  };
};

export const scheduleNotificationRetry = (job: Job<NotificationRecord>, policy: RetryPolicy, now: number): number | null =>
  nextRunAt(job, policy, now);

export const serializeNotification = (job: Job<NotificationRecord>): string => {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `recipient=${encodeURIComponent(String(record.recipient))}`,
    `templateId=${encodeURIComponent(String(record.templateId))}`,
    `channel=${encodeURIComponent(String(record.channel))}`,
    `scheduledAt=${encodeURIComponent(String(record.scheduledAt))}`,
    `expiresAt=${encodeURIComponent(String(record.expiresAt))}`,
    `priorityTier=${encodeURIComponent(String(record.priorityTier))}`,
    `locale=${encodeURIComponent(String(record.locale))}`,
    `attemptBudget=${encodeURIComponent(String(record.attemptBudget))}`,
    `notificationReference=${encodeURIComponent(String(record.notificationReference))}`,
    `notificationSequence=${encodeURIComponent(String(record.notificationSequence))}`,
    `notificationWindowDays=${encodeURIComponent(String(record.notificationWindowDays))}`,
    `notificationUpdatedAt=${encodeURIComponent(String(record.notificationUpdatedAt))}`,
    `notificationNote=${encodeURIComponent(String(record.notificationNote))}`,
    `notificationOwnerTeam=${encodeURIComponent(String(record.notificationOwnerTeam))}`,
    `notificationPriority=${encodeURIComponent(String(record.notificationPriority))}`,
    `notificationCorrelationId=${encodeURIComponent(String(record.notificationCorrelationId))}`,
    `notificationBatchKey=${encodeURIComponent(String(record.notificationBatchKey))}`,
    `notificationRevision=${encodeURIComponent(String(record.notificationRevision))}`,
    `notificationCreatedAt=${encodeURIComponent(String(record.notificationCreatedAt))}`,
    `notificationClosedAt=${encodeURIComponent(String(record.notificationClosedAt))}`,
    `notificationRegionCode=${encodeURIComponent(String(record.notificationRegionCode))}`,
    `notificationAttemptBudget=${encodeURIComponent(String(record.notificationAttemptBudget))}`,
    `notificationChecksumSeed=${encodeURIComponent(String(record.notificationChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
};
