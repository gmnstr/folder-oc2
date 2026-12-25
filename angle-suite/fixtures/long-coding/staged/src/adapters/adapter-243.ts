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
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultTelemetryConfig: TelemetryConfig = {
  adapterId: "adapter-243",
  endpoint: "https://ingest.example.invalid/sensorlake-243/telemetry",
  sourceSlug: "sensorlake-243",
  batchSize: 200,
  maxAttempts: 3,
  region: "north-plant",
  ownerTeam: "plant-dx",
};

const ATTRIBUTE_KEY_LIMIT243 = 48;
const ATTRIBUTE_VALUE_LIMIT243 = 512;

function readText243(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt243(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum243(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso243(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs243(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT243) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT243) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function canonicalFirmware(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0 || trimmed.length > 80) {
    throw new RangeError("firmware has an invalid canonical length");
  }
  return trimmed.toLowerCase();
}

export function describeTelemetry243(): Record<string, string | number> {
  return {
    adapterId: defaultTelemetryConfig.adapterId,
    endpoint: defaultTelemetryConfig.endpoint,
    sourceSlug: defaultTelemetryConfig.sourceSlug,
    batchSize: defaultTelemetryConfig.batchSize,
    maxAttempts: defaultTelemetryConfig.maxAttempts,
    region: defaultTelemetryConfig.region,
  };
}

export function normalizeTelemetry(raw: RawTelemetry): TelemetryRecord {
  const externalId = readText243(raw.externalId, "externalId");
  const deviceId = readText243(raw.deviceId, "deviceId");
  const metricName = readText243(raw.metricName, "metricName");
  const reading = readNum243(raw.reading, "reading");
  const unit = readText243(raw.unit, "unit");
  const capturedAt = readIso243(raw.capturedAt, "capturedAt");
  const ingestedAt = readIso243(raw.ingestedAt, "ingestedAt");
  const sequence = readInt243(raw.sequence, "sequence");
  const firmware = readText243(raw.firmware, "firmware");
  const telemetryReference = readText243(raw.telemetryReference, "telemetryReference");
  const telemetrySequence = readInt243(raw.telemetrySequence, "telemetrySequence");
  const telemetryWindowDays = readInt243(raw.telemetryWindowDays, "telemetryWindowDays");
  const telemetryUpdatedAt = readIso243(raw.telemetryUpdatedAt, "telemetryUpdatedAt");
  const telemetryNote = readText243(raw.telemetryNote, "telemetryNote");
  const telemetryOwnerTeam = readText243(raw.telemetryOwnerTeam, "telemetryOwnerTeam");
  const telemetryPriority = readInt243(raw.telemetryPriority, "telemetryPriority");
  const telemetryCorrelationId = readText243(raw.telemetryCorrelationId, "telemetryCorrelationId");
  const telemetryBatchKey = readText243(raw.telemetryBatchKey, "telemetryBatchKey");
  const telemetryRevision = readInt243(raw.telemetryRevision, "telemetryRevision");
  const telemetryCreatedAt = readIso243(raw.telemetryCreatedAt, "telemetryCreatedAt");
  const telemetryClosedAt = readIso243(raw.telemetryClosedAt, "telemetryClosedAt");
  const telemetryRegionCode = readText243(raw.telemetryRegionCode, "telemetryRegionCode");
  const telemetryAttemptBudget = readInt243(raw.telemetryAttemptBudget, "telemetryAttemptBudget");
  const telemetryChecksumSeed = readInt243(raw.telemetryChecksumSeed, "telemetryChecksumSeed");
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
    firmware: canonicalFirmware(raw.firmware),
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
    attributes: cleanAttrs243(raw.attributes),
  };
}

export function validateTelemetry(record: TelemetryRecord): void {
  if (record.firmware !== canonicalFirmware(record.firmware)) {
    throw new RangeError("firmware is not canonicalized");
  }
}

export function retryPolicyForTelemetry(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTelemetryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 75,
    maxMs: overrides.maxMs ?? 5000,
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
