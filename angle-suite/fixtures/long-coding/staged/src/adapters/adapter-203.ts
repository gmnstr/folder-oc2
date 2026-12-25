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
  adapterId: "adapter-203",
  endpoint: "https://ingest.example.invalid/inboxcast-203/notifications",
  sourceSlug: "inboxcast-203",
  batchSize: 57,
  maxAttempts: 6,
  region: "us-messaging",
  ownerTeam: "templates",
};

const ATTRIBUTE_KEY_LIMIT203 = 48;
const ATTRIBUTE_VALUE_LIMIT203 = 256;

const readText203 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt203 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum203 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso203 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs203 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT203) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT203) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const MAX_NOTIFICATIONSEQUENCE_203 = 1;
const MIN_NOTIFICATIONSEQUENCE_203 = 0;

export function mergeNotificationConfig203(partial: Partial<NotificationConfig>): NotificationConfig {
  return { ...defaultNotificationConfig, ...partial };
}

export const normalizeNotification = (raw: RawNotification): NotificationRecord => {
  const externalId = readText203(raw.externalId, "externalId");
  const recipient = readText203(raw.recipient, "recipient");
  const templateId = readText203(raw.templateId, "templateId");
  const channel = readText203(raw.channel, "channel");
  const scheduledAt = readIso203(raw.scheduledAt, "scheduledAt");
  const expiresAt = readIso203(raw.expiresAt, "expiresAt");
  const priorityTier = readText203(raw.priorityTier, "priorityTier");
  const locale = readText203(raw.locale, "locale");
  const attemptBudget = readInt203(raw.attemptBudget, "attemptBudget");
  const notificationReference = readText203(raw.notificationReference, "notificationReference");
  const notificationSequence = readInt203(raw.notificationSequence, "notificationSequence");
  const notificationWindowDays = readInt203(raw.notificationWindowDays, "notificationWindowDays");
  const notificationUpdatedAt = readIso203(raw.notificationUpdatedAt, "notificationUpdatedAt");
  const notificationNote = readText203(raw.notificationNote, "notificationNote");
  const notificationOwnerTeam = readText203(raw.notificationOwnerTeam, "notificationOwnerTeam");
  const notificationPriority = readInt203(raw.notificationPriority, "notificationPriority");
  const notificationCorrelationId = readText203(raw.notificationCorrelationId, "notificationCorrelationId");
  const notificationBatchKey = readText203(raw.notificationBatchKey, "notificationBatchKey");
  const notificationRevision = readInt203(raw.notificationRevision, "notificationRevision");
  const notificationCreatedAt = readIso203(raw.notificationCreatedAt, "notificationCreatedAt");
  const notificationClosedAt = readIso203(raw.notificationClosedAt, "notificationClosedAt");
  const notificationRegionCode = readText203(raw.notificationRegionCode, "notificationRegionCode");
  const notificationAttemptBudget = readInt203(raw.notificationAttemptBudget, "notificationAttemptBudget");
  const notificationChecksumSeed = readInt203(raw.notificationChecksumSeed, "notificationChecksumSeed");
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
    attributes: cleanAttrs203(raw.attributes),
  };
};

export const validateNotification = (record: NotificationRecord): void => {
  if (record.notificationSequence > MAX_NOTIFICATIONSEQUENCE_203) {
    throw new RangeError("notificationSequence exceeds the configured limit of 1");
  }
  if (record.notificationSequence < MIN_NOTIFICATIONSEQUENCE_203) {
    throw new RangeError("notificationSequence must be at least 0");
  }
};

export const retryPolicyForNotification = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultNotificationConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 200,
    maxMs: overrides.maxMs ?? 7500,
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
