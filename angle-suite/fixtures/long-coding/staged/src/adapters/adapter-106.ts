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
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultMeterConfig: MeterConfig = {
  adapterId: "adapter-106",
  endpoint: "https://ingest.example.invalid/energyline-106/meter-readings",
  sourceSlug: "energyline-106",
  batchSize: 40,
  maxAttempts: 2,
  region: "west-grid",
  ownerTeam: "field-ops",
};

const ATTRIBUTE_KEY_LIMIT106 = 48;
const ATTRIBUTE_VALUE_LIMIT106 = 256;

function readText106(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt106(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum106(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso106(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs106(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT106) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT106) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_READINGKWH_106 = 1000;
function roundReadingKwh(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("readingKwh must be finite before rounding");
  const raw = value * ROUND_SCALE_READINGKWH_106;
  const scaled = raw;
  return Math.round(scaled) / scale;
}

export function describeMeter106(): Record<string, string | number> {
  return {
    adapterId: defaultMeterConfig.adapterId,
    endpoint: defaultMeterConfig.endpoint,
    sourceSlug: defaultMeterConfig.sourceSlug,
    batchSize: defaultMeterConfig.batchSize,
    maxAttempts: defaultMeterConfig.maxAttempts,
    region: defaultMeterConfig.region,
  };
}

export class AdapterMeter106 {
  readonly config: MeterConfig = defaultMeterConfig;

  ingest(raw: RawMeter): MeterRecord {
    const externalId = readText106(raw.externalId, "externalId");
    const meterRef = readText106(raw.meterRef, "meterRef");
    const tariff = readText106(raw.tariff, "tariff");
    const readingKwh = readNum106(raw.readingKwh, "readingKwh");
    const intervalMinutes = readInt106(raw.intervalMinutes, "intervalMinutes");
    const recordedAt = readIso106(raw.recordedAt, "recordedAt");
    const ingestedAt = readIso106(raw.ingestedAt, "ingestedAt");
    const qualityFlag = readText106(raw.qualityFlag, "qualityFlag");
    const region = readText106(raw.region, "region");
    const meterReference = readText106(raw.meterReference, "meterReference");
    const meterSequence = readInt106(raw.meterSequence, "meterSequence");
    const meterWindowDays = readInt106(raw.meterWindowDays, "meterWindowDays");
    const meterUpdatedAt = readIso106(raw.meterUpdatedAt, "meterUpdatedAt");
    const meterNote = readText106(raw.meterNote, "meterNote");
    const meterOwnerTeam = readText106(raw.meterOwnerTeam, "meterOwnerTeam");
    const meterPriority = readInt106(raw.meterPriority, "meterPriority");
    const meterCorrelationId = readText106(raw.meterCorrelationId, "meterCorrelationId");
    const meterBatchKey = readText106(raw.meterBatchKey, "meterBatchKey");
    const meterRevision = readInt106(raw.meterRevision, "meterRevision");
    const meterCreatedAt = readIso106(raw.meterCreatedAt, "meterCreatedAt");
    const meterClosedAt = readIso106(raw.meterClosedAt, "meterClosedAt");
    const meterRegionCode = readText106(raw.meterRegionCode, "meterRegionCode");
    const meterAttemptBudget = readInt106(raw.meterAttemptBudget, "meterAttemptBudget");
    const meterChecksumSeed = readInt106(raw.meterChecksumSeed, "meterChecksumSeed");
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
      attributes: cleanAttrs106(raw.attributes),
    };
  }

  check(record: MeterRecord): void {
    if (record.readingKwh !== roundReadingKwh(record.readingKwh)) {
      throw new RangeError("readingKwh must be rounded to scale 1000 (half-up)");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultMeterConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 75,
      maxMs: overrides.maxMs ?? 2500,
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

export function createAdapterMeter106(): AdapterMeter106 {
  return new AdapterMeter106();
}
