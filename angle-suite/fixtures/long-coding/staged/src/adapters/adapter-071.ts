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
  adapterId: "adapter-071",
  endpoint: "https://ingest.example.invalid/inboxcast-071/notifications",
  sourceSlug: "inboxcast-071",
  batchSize: 40,
  maxAttempts: 3,
  region: "global",
  ownerTeam: "deliverability",
};

const ATTRIBUTE_KEY_LIMIT71 = 64;
const ATTRIBUTE_VALUE_LIMIT71 = 256;

const readText71 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt71 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum71 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso71 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs71 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT71) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT71) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const FLOOR_NOTIFICATIONATTEMPTBUDGET_71 = 1;
const CEILING_NOTIFICATIONATTEMPTBUDGET_71 = 4;

export function mergeNotificationConfig71(partial: Partial<NotificationConfig>): NotificationConfig {
  return { ...defaultNotificationConfig, ...partial };
}

export const normalizeNotification = (raw: RawNotification): NotificationRecord => {
  const externalId = readText71(raw.externalId, "externalId");
  const recipient = readText71(raw.recipient, "recipient");
  const templateId = readText71(raw.templateId, "templateId");
  const channel = readText71(raw.channel, "channel");
  const scheduledAt = readIso71(raw.scheduledAt, "scheduledAt");
  const expiresAt = readIso71(raw.expiresAt, "expiresAt");
  const priorityTier = readText71(raw.priorityTier, "priorityTier");
  const locale = readText71(raw.locale, "locale");
  const attemptBudget = readInt71(raw.attemptBudget, "attemptBudget");
  const notificationReference = readText71(raw.notificationReference, "notificationReference");
  const notificationSequence = readInt71(raw.notificationSequence, "notificationSequence");
  const notificationWindowDays = readInt71(raw.notificationWindowDays, "notificationWindowDays");
  const notificationUpdatedAt = readIso71(raw.notificationUpdatedAt, "notificationUpdatedAt");
  const notificationNote = readText71(raw.notificationNote, "notificationNote");
  const notificationOwnerTeam = readText71(raw.notificationOwnerTeam, "notificationOwnerTeam");
  const notificationPriority = readInt71(raw.notificationPriority, "notificationPriority");
  const notificationCorrelationId = readText71(raw.notificationCorrelationId, "notificationCorrelationId");
  const notificationBatchKey = readText71(raw.notificationBatchKey, "notificationBatchKey");
  const notificationRevision = readInt71(raw.notificationRevision, "notificationRevision");
  const notificationCreatedAt = readIso71(raw.notificationCreatedAt, "notificationCreatedAt");
  const notificationClosedAt = readIso71(raw.notificationClosedAt, "notificationClosedAt");
  const notificationRegionCode = readText71(raw.notificationRegionCode, "notificationRegionCode");
  const notificationAttemptBudget = readInt71(raw.notificationAttemptBudget, "notificationAttemptBudget");
  const notificationChecksumSeed = readInt71(raw.notificationChecksumSeed, "notificationChecksumSeed");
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
    attributes: cleanAttrs71(raw.attributes),
  };
};

export const validateNotification = (record: NotificationRecord): void => {
  if (record.notificationAttemptBudget < FLOOR_NOTIFICATIONATTEMPTBUDGET_71) {
    throw new RangeError("notificationAttemptBudget is below the configured limit floor of 1");
  }
  if (record.notificationAttemptBudget > CEILING_NOTIFICATIONATTEMPTBUDGET_71) {
    throw new RangeError("notificationAttemptBudget exceeds the configured ceiling");
  }
};

export const retryPolicyForNotification = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultNotificationConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 1800,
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
