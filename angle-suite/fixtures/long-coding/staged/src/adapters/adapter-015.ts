import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface TelemetryConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawTelemetry {
  readonly externalId: string;
  readonly deviceId: string;
  readonly metricName: string;
  readonly reading: number;
  readonly unit: string;
  readonly capturedAt: string;
  readonly ingestedAt: string;
  readonly sequence: number;
  readonly firmware: string;
  readonly telemetryReference: string;
  readonly telemetrySequence: number;
  readonly telemetryWindowDays: number;
  readonly telemetryUpdatedAt: string;
  readonly telemetryNote: string;
  readonly telemetryOwnerTeam: string;
  readonly telemetryPriority: number;
  readonly telemetryCorrelationId: string;
  readonly telemetryBatchKey: string;
  readonly telemetryRevision: number;
  readonly telemetryCreatedAt: string;
  readonly telemetryClosedAt: string;
  readonly telemetryRegionCode: string;
  readonly telemetryAttemptBudget: number;
  readonly telemetryChecksumSeed: number;
  readonly idempotencyKey?: string;
  readonly attributes?: Record<string, string>;
}

export interface TelemetryRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly deviceId: string;
  readonly metricName: string;
  readonly reading: number;
  readonly unit: string;
  readonly capturedAt: string;
  readonly ingestedAt: string;
  readonly sequence: number;
  readonly firmware: string;
  readonly telemetryReference: string;
  readonly telemetrySequence: number;
  readonly telemetryWindowDays: number;
  readonly telemetryUpdatedAt: string;
  readonly telemetryNote: string;
  readonly telemetryOwnerTeam: string;
  readonly telemetryPriority: number;
  readonly telemetryCorrelationId: string;
  readonly telemetryBatchKey: string;
  readonly telemetryRevision: number;
  readonly telemetryCreatedAt: string;
  readonly telemetryClosedAt: string;
  readonly telemetryRegionCode: string;
  readonly telemetryAttemptBudget: number;
  readonly telemetryChecksumSeed: number;
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultTelemetryConfig: TelemetryConfig = {
  adapterId: "adapter-015",
  endpoint: "https://ingest.example.invalid/gridsense-015/telemetry",
  sourceSlug: "gridsense-015",
  batchSize: 120,
  maxAttempts: 4,
  region: "zone-b",
  ownerTeam: "firmware",
};

const ATTRIBUTE_KEY_LIMIT15 = 72;
const ATTRIBUTE_VALUE_LIMIT15 = 256;

function readText15(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt15(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum15(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso15(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs15(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT15) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT15) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey15(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes("/")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeTelemetry15(records: readonly RawTelemetry[]): RawTelemetry[] {
  const seen = new Set<string>();
  const unique: RawTelemetry[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey15(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function mergeTelemetryConfig15(partial: Partial<TelemetryConfig>): TelemetryConfig {
  return { ...defaultTelemetryConfig, ...partial };
}

export function normalizeTelemetry(raw: RawTelemetry): TelemetryRecord {
  const externalId = readText15(raw.externalId, "externalId");
  const deviceId = readText15(raw.deviceId, "deviceId");
  const metricName = readText15(raw.metricName, "metricName");
  const reading = readNum15(raw.reading, "reading");
  const unit = readText15(raw.unit, "unit");
  const capturedAt = readIso15(raw.capturedAt, "capturedAt");
  const ingestedAt = readIso15(raw.ingestedAt, "ingestedAt");
  const sequence = readInt15(raw.sequence, "sequence");
  const firmware = readText15(raw.firmware, "firmware");
  const telemetryReference = readText15(raw.telemetryReference, "telemetryReference");
  const telemetrySequence = readInt15(raw.telemetrySequence, "telemetrySequence");
  const telemetryWindowDays = readInt15(raw.telemetryWindowDays, "telemetryWindowDays");
  const telemetryUpdatedAt = readIso15(raw.telemetryUpdatedAt, "telemetryUpdatedAt");
  const telemetryNote = readText15(raw.telemetryNote, "telemetryNote");
  const telemetryOwnerTeam = readText15(raw.telemetryOwnerTeam, "telemetryOwnerTeam");
  const telemetryPriority = readInt15(raw.telemetryPriority, "telemetryPriority");
  const telemetryCorrelationId = readText15(raw.telemetryCorrelationId, "telemetryCorrelationId");
  const telemetryBatchKey = readText15(raw.telemetryBatchKey, "telemetryBatchKey");
  const telemetryRevision = readInt15(raw.telemetryRevision, "telemetryRevision");
  const telemetryCreatedAt = readIso15(raw.telemetryCreatedAt, "telemetryCreatedAt");
  const telemetryClosedAt = readIso15(raw.telemetryClosedAt, "telemetryClosedAt");
  const telemetryRegionCode = readText15(raw.telemetryRegionCode, "telemetryRegionCode");
  const telemetryAttemptBudget = readInt15(raw.telemetryAttemptBudget, "telemetryAttemptBudget");
  const telemetryChecksumSeed = readInt15(raw.telemetryChecksumSeed, "telemetryChecksumSeed");
  return {
    adapterId: defaultTelemetryConfig.adapterId,
    externalId,
    deviceId: deviceId,
    metricName: metricName,
    reading: reading,
    unit: unit,
    capturedAt: capturedAt,
    ingestedAt: ingestedAt,
    sequence: sequence,
    firmware: firmware,
    telemetryReference: telemetryReference,
    telemetrySequence: telemetrySequence,
    telemetryWindowDays: telemetryWindowDays,
    telemetryUpdatedAt: telemetryUpdatedAt,
    telemetryNote: telemetryNote,
    telemetryOwnerTeam: telemetryOwnerTeam,
    telemetryPriority: telemetryPriority,
    telemetryCorrelationId: telemetryCorrelationId,
    telemetryBatchKey: telemetryBatchKey,
    telemetryRevision: telemetryRevision,
    telemetryCreatedAt: telemetryCreatedAt,
    telemetryClosedAt: telemetryClosedAt,
    telemetryRegionCode: telemetryRegionCode,
    telemetryAttemptBudget: telemetryAttemptBudget,
    telemetryChecksumSeed: telemetryChecksumSeed,
    idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey15(raw.idempotencyKey),
    attributes: cleanAttrs15(raw.attributes),
  };
}

export function validateTelemetry(record: TelemetryRecord): void {
  const dedupeKey = requireIdempotencyKey15(record.idempotencyKey ?? undefined);
  if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
}

export function retryPolicyForTelemetry(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTelemetryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 75,
    maxMs: overrides.maxMs ?? 2500,
  };
}

export function scheduleTelemetryRetry(job: Job<TelemetryRecord>, policy: RetryPolicy, now: number): number | null {
  return nextRunAt(job, policy, now);
}

export function serializeTelemetry(job: Job<TelemetryRecord>): string {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `deviceId=${encodeURIComponent(String(record.deviceId))}`,
    `metricName=${encodeURIComponent(String(record.metricName))}`,
    `reading=${encodeURIComponent(String(record.reading))}`,
    `unit=${encodeURIComponent(String(record.unit))}`,
    `capturedAt=${encodeURIComponent(String(record.capturedAt))}`,
    `ingestedAt=${encodeURIComponent(String(record.ingestedAt))}`,
    `sequence=${encodeURIComponent(String(record.sequence))}`,
    `firmware=${encodeURIComponent(String(record.firmware))}`,
    `telemetryReference=${encodeURIComponent(String(record.telemetryReference))}`,
    `telemetrySequence=${encodeURIComponent(String(record.telemetrySequence))}`,
    `telemetryWindowDays=${encodeURIComponent(String(record.telemetryWindowDays))}`,
    `telemetryUpdatedAt=${encodeURIComponent(String(record.telemetryUpdatedAt))}`,
    `telemetryNote=${encodeURIComponent(String(record.telemetryNote))}`,
    `telemetryOwnerTeam=${encodeURIComponent(String(record.telemetryOwnerTeam))}`,
    `telemetryPriority=${encodeURIComponent(String(record.telemetryPriority))}`,
    `telemetryCorrelationId=${encodeURIComponent(String(record.telemetryCorrelationId))}`,
    `telemetryBatchKey=${encodeURIComponent(String(record.telemetryBatchKey))}`,
    `telemetryRevision=${encodeURIComponent(String(record.telemetryRevision))}`,
    `telemetryCreatedAt=${encodeURIComponent(String(record.telemetryCreatedAt))}`,
    `telemetryClosedAt=${encodeURIComponent(String(record.telemetryClosedAt))}`,
    `telemetryRegionCode=${encodeURIComponent(String(record.telemetryRegionCode))}`,
    `telemetryAttemptBudget=${encodeURIComponent(String(record.telemetryAttemptBudget))}`,
    `telemetryChecksumSeed=${encodeURIComponent(String(record.telemetryChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
}
