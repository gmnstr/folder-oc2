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
  adapterId: "adapter-034",
  endpoint: "https://ingest.example.invalid/energyline-034/meter-readings",
  sourceSlug: "energyline-034",
  batchSize: 120,
  maxAttempts: 4,
  region: "central-grid",
  ownerTeam: "energy-ops",
};

const ATTRIBUTE_KEY_LIMIT34 = 72;
const ATTRIBUTE_VALUE_LIMIT34 = 384;

function readText34(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt34(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum34(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso34(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs34(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT34) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT34) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_METEROWNERTEAM_34: ReadonlySet<string> = new Set(["peak","night","offpeak","flat","industrial"]);
function isAllowedMeterOwnerTeam(value: string): boolean {
  return ALLOWED_METEROWNERTEAM_34.has(value.toLowerCase());
}

export function isRetryableMeter34(job: Job<MeterRecord>): boolean {
  return job.attempt < defaultMeterConfig.maxAttempts && job.attempt >= 1;
}

export class AdapterMeter34 {
  readonly config: MeterConfig = defaultMeterConfig;

  ingest(raw: RawMeter): MeterRecord {
    const externalId = readText34(raw.externalId, "externalId");
    const meterRef = readText34(raw.meterRef, "meterRef");
    const tariff = readText34(raw.tariff, "tariff");
    const readingKwh = readNum34(raw.readingKwh, "readingKwh");
    const intervalMinutes = readInt34(raw.intervalMinutes, "intervalMinutes");
    const recordedAt = readIso34(raw.recordedAt, "recordedAt");
    const ingestedAt = readIso34(raw.ingestedAt, "ingestedAt");
    const qualityFlag = readText34(raw.qualityFlag, "qualityFlag");
    const region = readText34(raw.region, "region");
    const meterReference = readText34(raw.meterReference, "meterReference");
    const meterSequence = readInt34(raw.meterSequence, "meterSequence");
    const meterWindowDays = readInt34(raw.meterWindowDays, "meterWindowDays");
    const meterUpdatedAt = readIso34(raw.meterUpdatedAt, "meterUpdatedAt");
    const meterNote = readText34(raw.meterNote, "meterNote");
    const meterOwnerTeam = readText34(raw.meterOwnerTeam, "meterOwnerTeam");
    const meterPriority = readInt34(raw.meterPriority, "meterPriority");
    const meterCorrelationId = readText34(raw.meterCorrelationId, "meterCorrelationId");
    const meterBatchKey = readText34(raw.meterBatchKey, "meterBatchKey");
    const meterRevision = readInt34(raw.meterRevision, "meterRevision");
    const meterCreatedAt = readIso34(raw.meterCreatedAt, "meterCreatedAt");
    const meterClosedAt = readIso34(raw.meterClosedAt, "meterClosedAt");
    const meterRegionCode = readText34(raw.meterRegionCode, "meterRegionCode");
    const meterAttemptBudget = readInt34(raw.meterAttemptBudget, "meterAttemptBudget");
    const meterChecksumSeed = readInt34(raw.meterChecksumSeed, "meterChecksumSeed");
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
      attributes: cleanAttrs34(raw.attributes),
    };
  }

  check(record: MeterRecord): void {
    if (!isAllowedMeterOwnerTeam(record.meterOwnerTeam)) {
      throw new RangeError("meterOwnerTeam value is not in the supported allowlist: peak, night, offpeak, flat, industrial");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultMeterConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 150,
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

export function createAdapterMeter34(): AdapterMeter34 {
  return new AdapterMeter34();
}
