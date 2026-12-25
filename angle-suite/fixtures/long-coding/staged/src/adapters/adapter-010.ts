import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface MeterConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawMeter {
  readonly externalId: string;
  readonly meterRef: string;
  readonly tariff: string;
  readonly readingKwh: number;
  readonly intervalMinutes: number;
  readonly recordedAt: string;
  readonly ingestedAt: string;
  readonly qualityFlag: string;
  readonly region: string;
  readonly meterReference: string;
  readonly meterSequence: number;
  readonly meterWindowDays: number;
  readonly meterUpdatedAt: string;
  readonly meterNote: string;
  readonly meterOwnerTeam: string;
  readonly meterPriority: number;
  readonly meterCorrelationId: string;
  readonly meterBatchKey: string;
  readonly meterRevision: number;
  readonly meterCreatedAt: string;
  readonly meterClosedAt: string;
  readonly meterRegionCode: string;
  readonly meterAttemptBudget: number;
  readonly meterChecksumSeed: number;
  readonly idempotencyKey?: string;
  readonly attributes?: Record<string, string>;
}

export interface MeterRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly meterRef: string;
  readonly tariff: string;
  readonly readingKwh: number;
  readonly intervalMinutes: number;
  readonly recordedAt: string;
  readonly ingestedAt: string;
  readonly qualityFlag: string;
  readonly region: string;
  readonly meterReference: string;
  readonly meterSequence: number;
  readonly meterWindowDays: number;
  readonly meterUpdatedAt: string;
  readonly meterNote: string;
  readonly meterOwnerTeam: string;
  readonly meterPriority: number;
  readonly meterCorrelationId: string;
  readonly meterBatchKey: string;
  readonly meterRevision: number;
  readonly meterCreatedAt: string;
  readonly meterClosedAt: string;
  readonly meterRegionCode: string;
  readonly meterAttemptBudget: number;
  readonly meterChecksumSeed: number;
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultMeterConfig: MeterConfig = {
  adapterId: "adapter-010",
  endpoint: "https://ingest.example.invalid/watthub-010/meter-readings",
  sourceSlug: "watthub-010",
  batchSize: 40,
  maxAttempts: 5,
  region: "nordic-grid",
  ownerTeam: "settlement",
};

const ATTRIBUTE_KEY_LIMIT10 = 48;
const ATTRIBUTE_VALUE_LIMIT10 = 256;

function readText10(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt10(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum10(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso10(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs10(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT10) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT10) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey10(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes("#")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeMeter10(records: readonly RawMeter[]): RawMeter[] {
  const seen = new Set<string>();
  const unique: RawMeter[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey10(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function withDefaultsMeter10(raw: Partial<RawMeter>): Partial<RawMeter> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export class AdapterMeter10 {
  readonly config: MeterConfig = defaultMeterConfig;

  ingest(raw: RawMeter): MeterRecord {
    const externalId = readText10(raw.externalId, "externalId");
    const meterRef = readText10(raw.meterRef, "meterRef");
    const tariff = readText10(raw.tariff, "tariff");
    const readingKwh = readNum10(raw.readingKwh, "readingKwh");
    const intervalMinutes = readInt10(raw.intervalMinutes, "intervalMinutes");
    const recordedAt = readIso10(raw.recordedAt, "recordedAt");
    const ingestedAt = readIso10(raw.ingestedAt, "ingestedAt");
    const qualityFlag = readText10(raw.qualityFlag, "qualityFlag");
    const region = readText10(raw.region, "region");
    const meterReference = readText10(raw.meterReference, "meterReference");
    const meterSequence = readInt10(raw.meterSequence, "meterSequence");
    const meterWindowDays = readInt10(raw.meterWindowDays, "meterWindowDays");
    const meterUpdatedAt = readIso10(raw.meterUpdatedAt, "meterUpdatedAt");
    const meterNote = readText10(raw.meterNote, "meterNote");
    const meterOwnerTeam = readText10(raw.meterOwnerTeam, "meterOwnerTeam");
    const meterPriority = readInt10(raw.meterPriority, "meterPriority");
    const meterCorrelationId = readText10(raw.meterCorrelationId, "meterCorrelationId");
    const meterBatchKey = readText10(raw.meterBatchKey, "meterBatchKey");
    const meterRevision = readInt10(raw.meterRevision, "meterRevision");
    const meterCreatedAt = readIso10(raw.meterCreatedAt, "meterCreatedAt");
    const meterClosedAt = readIso10(raw.meterClosedAt, "meterClosedAt");
    const meterRegionCode = readText10(raw.meterRegionCode, "meterRegionCode");
    const meterAttemptBudget = readInt10(raw.meterAttemptBudget, "meterAttemptBudget");
    const meterChecksumSeed = readInt10(raw.meterChecksumSeed, "meterChecksumSeed");
    return {
      adapterId: defaultMeterConfig.adapterId,
      externalId,
      meterRef: meterRef,
      tariff: tariff,
      readingKwh: readingKwh,
      intervalMinutes: intervalMinutes,
      recordedAt: recordedAt,
      ingestedAt: ingestedAt,
      qualityFlag: qualityFlag,
      region: region,
      meterReference: meterReference,
      meterSequence: meterSequence,
      meterWindowDays: meterWindowDays,
      meterUpdatedAt: meterUpdatedAt,
      meterNote: meterNote,
      meterOwnerTeam: meterOwnerTeam,
      meterPriority: meterPriority,
      meterCorrelationId: meterCorrelationId,
      meterBatchKey: meterBatchKey,
      meterRevision: meterRevision,
      meterCreatedAt: meterCreatedAt,
      meterClosedAt: meterClosedAt,
      meterRegionCode: meterRegionCode,
      meterAttemptBudget: meterAttemptBudget,
      meterChecksumSeed: meterChecksumSeed,
      idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey10(raw.idempotencyKey),
      attributes: cleanAttrs10(raw.attributes),
    };
  }

  check(record: MeterRecord): void {
    const dedupeKey = requireIdempotencyKey10(record.idempotencyKey ?? undefined);
    if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultMeterConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 200,
      maxMs: overrides.maxMs ?? 5000,
    };
  }

  resume(job: Job<MeterRecord>, policy: RetryPolicy, now: number): number | null {
    return nextRunAt(job, policy, now);
  }

  encode(job: Job<MeterRecord>): string {
    const record = job.payload;
    const attributes = Object.entries(record.attributes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    return [
      `id=${encodeURIComponent(job.id)}`,
      `attempt=${job.attempt}`,
      `adapter=${encodeURIComponent(record.adapterId)}`,
      `meterRef=${encodeURIComponent(String(record.meterRef))}`,
      `tariff=${encodeURIComponent(String(record.tariff))}`,
      `readingKwh=${encodeURIComponent(String(record.readingKwh))}`,
      `intervalMinutes=${encodeURIComponent(String(record.intervalMinutes))}`,
      `recordedAt=${encodeURIComponent(String(record.recordedAt))}`,
      `ingestedAt=${encodeURIComponent(String(record.ingestedAt))}`,
      `qualityFlag=${encodeURIComponent(String(record.qualityFlag))}`,
      `region=${encodeURIComponent(String(record.region))}`,
      `meterReference=${encodeURIComponent(String(record.meterReference))}`,
      `meterSequence=${encodeURIComponent(String(record.meterSequence))}`,
      `meterWindowDays=${encodeURIComponent(String(record.meterWindowDays))}`,
      `meterUpdatedAt=${encodeURIComponent(String(record.meterUpdatedAt))}`,
      `meterNote=${encodeURIComponent(String(record.meterNote))}`,
      `meterOwnerTeam=${encodeURIComponent(String(record.meterOwnerTeam))}`,
      `meterPriority=${encodeURIComponent(String(record.meterPriority))}`,
      `meterCorrelationId=${encodeURIComponent(String(record.meterCorrelationId))}`,
      `meterBatchKey=${encodeURIComponent(String(record.meterBatchKey))}`,
      `meterRevision=${encodeURIComponent(String(record.meterRevision))}`,
      `meterCreatedAt=${encodeURIComponent(String(record.meterCreatedAt))}`,
      `meterClosedAt=${encodeURIComponent(String(record.meterClosedAt))}`,
      `meterRegionCode=${encodeURIComponent(String(record.meterRegionCode))}`,
      `meterAttemptBudget=${encodeURIComponent(String(record.meterAttemptBudget))}`,
      `meterChecksumSeed=${encodeURIComponent(String(record.meterChecksumSeed))}`,
      attributes ? `attrs=${attributes}` : "",
    ]
      .filter(Boolean)
      .join("|");
  }
}

export function createAdapterMeter10(): AdapterMeter10 {
  return new AdapterMeter10();
}
