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
  adapterId: "adapter-039",
  endpoint: "https://ingest.example.invalid/gridsense-039/telemetry",
  sourceSlug: "gridsense-039",
  batchSize: 40,
  maxAttempts: 3,
  region: "zone-c",
  ownerTeam: "edge-ops",
};

const ATTRIBUTE_KEY_LIMIT39 = 64;
const ATTRIBUTE_VALUE_LIMIT39 = 512;

function readText39(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt39(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum39(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso39(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs39(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT39) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT39) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_TELEMETRYREFERENCE_39: ReadonlySet<string> = new Set(["kelvin","pascal","celsius","hz","volt"]);
function isAllowedTelemetryReference(value: string): boolean {
  return ALLOWED_TELEMETRYREFERENCE_39.has(value.toUpperCase());
}

export function describeTelemetry39(): Record<string, string | number> {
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
  const externalId = readText39(raw.externalId, "externalId");
  const deviceId = readText39(raw.deviceId, "deviceId");
  const metricName = readText39(raw.metricName, "metricName");
  const reading = readNum39(raw.reading, "reading");
  const unit = readText39(raw.unit, "unit");
  const capturedAt = readIso39(raw.capturedAt, "capturedAt");
  const ingestedAt = readIso39(raw.ingestedAt, "ingestedAt");
  const sequence = readInt39(raw.sequence, "sequence");
  const firmware = readText39(raw.firmware, "firmware");
  const telemetryReference = readText39(raw.telemetryReference, "telemetryReference");
  const telemetrySequence = readInt39(raw.telemetrySequence, "telemetrySequence");
  const telemetryWindowDays = readInt39(raw.telemetryWindowDays, "telemetryWindowDays");
  const telemetryUpdatedAt = readIso39(raw.telemetryUpdatedAt, "telemetryUpdatedAt");
  const telemetryNote = readText39(raw.telemetryNote, "telemetryNote");
  const telemetryOwnerTeam = readText39(raw.telemetryOwnerTeam, "telemetryOwnerTeam");
  const telemetryPriority = readInt39(raw.telemetryPriority, "telemetryPriority");
  const telemetryCorrelationId = readText39(raw.telemetryCorrelationId, "telemetryCorrelationId");
  const telemetryBatchKey = readText39(raw.telemetryBatchKey, "telemetryBatchKey");
  const telemetryRevision = readInt39(raw.telemetryRevision, "telemetryRevision");
  const telemetryCreatedAt = readIso39(raw.telemetryCreatedAt, "telemetryCreatedAt");
  const telemetryClosedAt = readIso39(raw.telemetryClosedAt, "telemetryClosedAt");
  const telemetryRegionCode = readText39(raw.telemetryRegionCode, "telemetryRegionCode");
  const telemetryAttemptBudget = readInt39(raw.telemetryAttemptBudget, "telemetryAttemptBudget");
  const telemetryChecksumSeed = readInt39(raw.telemetryChecksumSeed, "telemetryChecksumSeed");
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
    attributes: cleanAttrs39(raw.attributes),
  };
}

export function validateTelemetry(record: TelemetryRecord): void {
  if (!isAllowedTelemetryReference(record.telemetryReference)) {
    throw new RangeError("telemetryReference value is not in the supported allowlist: kelvin, pascal, celsius, hz, volt");
  }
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
