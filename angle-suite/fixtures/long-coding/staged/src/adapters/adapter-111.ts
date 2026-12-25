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
  adapterId: "adapter-111",
  endpoint: "https://ingest.example.invalid/sensorlake-111/telemetry",
  sourceSlug: "sensorlake-111",
  batchSize: 120,
  maxAttempts: 5,
  region: "zone-a",
  ownerTeam: "firmware",
};

const ATTRIBUTE_KEY_LIMIT111 = 72;
const ATTRIBUTE_VALUE_LIMIT111 = 256;

function readText111(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt111(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum111(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso111(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs111(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT111) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT111) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_TELEMETRYATTEMPTBUDGET_111 = 100;
function roundTelemetryAttemptBudget(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("telemetryAttemptBudget must be finite before rounding");
  const raw = value * ROUND_SCALE_TELEMETRYATTEMPTBUDGET_111;
  const scaled = raw;
  return Math.round(scaled / 2) * 2 / scale;
}

export function describeTelemetry111(): Record<string, string | number> {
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
  const externalId = readText111(raw.externalId, "externalId");
  const deviceId = readText111(raw.deviceId, "deviceId");
  const metricName = readText111(raw.metricName, "metricName");
  const reading = readNum111(raw.reading, "reading");
  const unit = readText111(raw.unit, "unit");
  const capturedAt = readIso111(raw.capturedAt, "capturedAt");
  const ingestedAt = readIso111(raw.ingestedAt, "ingestedAt");
  const sequence = readInt111(raw.sequence, "sequence");
  const firmware = readText111(raw.firmware, "firmware");
  const telemetryReference = readText111(raw.telemetryReference, "telemetryReference");
  const telemetrySequence = readInt111(raw.telemetrySequence, "telemetrySequence");
  const telemetryWindowDays = readInt111(raw.telemetryWindowDays, "telemetryWindowDays");
  const telemetryUpdatedAt = readIso111(raw.telemetryUpdatedAt, "telemetryUpdatedAt");
  const telemetryNote = readText111(raw.telemetryNote, "telemetryNote");
  const telemetryOwnerTeam = readText111(raw.telemetryOwnerTeam, "telemetryOwnerTeam");
  const telemetryPriority = readInt111(raw.telemetryPriority, "telemetryPriority");
  const telemetryCorrelationId = readText111(raw.telemetryCorrelationId, "telemetryCorrelationId");
  const telemetryBatchKey = readText111(raw.telemetryBatchKey, "telemetryBatchKey");
  const telemetryRevision = readInt111(raw.telemetryRevision, "telemetryRevision");
  const telemetryCreatedAt = readIso111(raw.telemetryCreatedAt, "telemetryCreatedAt");
  const telemetryClosedAt = readIso111(raw.telemetryClosedAt, "telemetryClosedAt");
  const telemetryRegionCode = readText111(raw.telemetryRegionCode, "telemetryRegionCode");
  const telemetryAttemptBudget = readInt111(raw.telemetryAttemptBudget, "telemetryAttemptBudget");
  const telemetryChecksumSeed = readInt111(raw.telemetryChecksumSeed, "telemetryChecksumSeed");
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
    attributes: cleanAttrs111(raw.attributes),
  };
}

export function validateTelemetry(record: TelemetryRecord): void {
  if (record.telemetryAttemptBudget !== roundTelemetryAttemptBudget(record.telemetryAttemptBudget)) {
    throw new RangeError("telemetryAttemptBudget must be rounded to scale 100 (half-even)");
  }
}

export function retryPolicyForTelemetry(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTelemetryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
    maxMs: overrides.maxMs ?? 7500,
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
