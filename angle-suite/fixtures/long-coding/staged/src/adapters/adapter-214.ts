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
  adapterId: "adapter-214",
  endpoint: "https://ingest.example.invalid/energyline-214/meter-readings",
  sourceSlug: "energyline-214",
  batchSize: 120,
  maxAttempts: 5,
  region: "nordic-grid",
  ownerTeam: "metering",
};

const ATTRIBUTE_KEY_LIMIT214 = 64;
const ATTRIBUTE_VALUE_LIMIT214 = 512;

function readText214(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt214(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum214(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso214(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs214(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT214) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT214) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function checksum214(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("tariff contains an unsupported character");
    total += code * ((pos % 7) + 1);
  }
  return total % 89;
}

function validateTariffChecksum(value: string): void {
  if (!new RegExp("^[A-Z]{2,6}[0-9]{3,8}-[0-9]{2}$").test(value)) {
    throw new RangeError("tariff is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum214(payload!) !== Number(digits)) {
    throw new RangeError("tariff checksum check failed (expected modulus 89)");
  }
}

export function describeMeter214(): Record<string, string | number> {
  return {
    adapterId: defaultMeterConfig.adapterId,
    endpoint: defaultMeterConfig.endpoint,
    sourceSlug: defaultMeterConfig.sourceSlug,
    batchSize: defaultMeterConfig.batchSize,
    maxAttempts: defaultMeterConfig.maxAttempts,
    region: defaultMeterConfig.region,
  };
}

export class AdapterMeter214 {
  readonly config: MeterConfig = defaultMeterConfig;

  ingest(raw: RawMeter): MeterRecord {
    const externalId = readText214(raw.externalId, "externalId");
    const meterRef = readText214(raw.meterRef, "meterRef");
    const tariff = readText214(raw.tariff, "tariff");
    const readingKwh = readNum214(raw.readingKwh, "readingKwh");
    const intervalMinutes = readInt214(raw.intervalMinutes, "intervalMinutes");
    const recordedAt = readIso214(raw.recordedAt, "recordedAt");
    const ingestedAt = readIso214(raw.ingestedAt, "ingestedAt");
    const qualityFlag = readText214(raw.qualityFlag, "qualityFlag");
    const region = readText214(raw.region, "region");
    const meterReference = readText214(raw.meterReference, "meterReference");
    const meterSequence = readInt214(raw.meterSequence, "meterSequence");
    const meterWindowDays = readInt214(raw.meterWindowDays, "meterWindowDays");
    const meterUpdatedAt = readIso214(raw.meterUpdatedAt, "meterUpdatedAt");
    const meterNote = readText214(raw.meterNote, "meterNote");
    const meterOwnerTeam = readText214(raw.meterOwnerTeam, "meterOwnerTeam");
    const meterPriority = readInt214(raw.meterPriority, "meterPriority");
    const meterCorrelationId = readText214(raw.meterCorrelationId, "meterCorrelationId");
    const meterBatchKey = readText214(raw.meterBatchKey, "meterBatchKey");
    const meterRevision = readInt214(raw.meterRevision, "meterRevision");
    const meterCreatedAt = readIso214(raw.meterCreatedAt, "meterCreatedAt");
    const meterClosedAt = readIso214(raw.meterClosedAt, "meterClosedAt");
    const meterRegionCode = readText214(raw.meterRegionCode, "meterRegionCode");
    const meterAttemptBudget = readInt214(raw.meterAttemptBudget, "meterAttemptBudget");
    const meterChecksumSeed = readInt214(raw.meterChecksumSeed, "meterChecksumSeed");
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
      attributes: cleanAttrs214(raw.attributes),
    };
  }

  check(record: MeterRecord): void {
    validateTariffChecksum(record.tariff);
    if (record.tariff.length < 5) throw new RangeError("tariff is too short for checksum verification");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultMeterConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 200,
      maxMs: overrides.maxMs ?? 1800,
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

export function createAdapterMeter214(): AdapterMeter214 {
  return new AdapterMeter214();
}
