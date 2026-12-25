import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface AccessConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawAccess {
  readonly externalId: string;
  readonly principalId: string;
  readonly resource: string;
  readonly action: string;
  readonly role: string;
  readonly grantedAt: string;
  readonly expiresAt: string;
  readonly ticketRef: string;
  readonly mfaLevel: number;
  readonly accessReference: string;
  readonly accessSequence: number;
  readonly accessWindowDays: number;
  readonly accessUpdatedAt: string;
  readonly accessNote: string;
  readonly accessOwnerTeam: string;
  readonly accessPriority: number;
  readonly accessCorrelationId: string;
  readonly accessBatchKey: string;
  readonly accessRevision: number;
  readonly accessCreatedAt: string;
  readonly accessClosedAt: string;
  readonly accessRegionCode: string;
  readonly accessAttemptBudget: number;
  readonly accessChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface AccessRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly principalId: string;
  readonly resource: string;
  readonly action: string;
  readonly role: string;
  readonly grantedAt: string;
  readonly expiresAt: string;
  readonly ticketRef: string;
  readonly mfaLevel: number;
  readonly accessReference: string;
  readonly accessSequence: number;
  readonly accessWindowDays: number;
  readonly accessUpdatedAt: string;
  readonly accessNote: string;
  readonly accessOwnerTeam: string;
  readonly accessPriority: number;
  readonly accessCorrelationId: string;
  readonly accessBatchKey: string;
  readonly accessRevision: number;
  readonly accessCreatedAt: string;
  readonly accessClosedAt: string;
  readonly accessRegionCode: string;
  readonly accessAttemptBudget: number;
  readonly accessChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultAccessConfig: AccessConfig = {
  adapterId: "adapter-235",
  endpoint: "https://ingest.example.invalid/vaultgrant-235/access-requests",
  sourceSlug: "vaultgrant-235",
  batchSize: 57,
  maxAttempts: 6,
  region: "ops-us",
  ownerTeam: "platform",
};

const ATTRIBUTE_KEY_LIMIT235 = 72;
const ATTRIBUTE_VALUE_LIMIT235 = 512;

function readText235(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt235(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum235(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso235(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs235(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT235) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT235) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_ACCESSPRIORITY_235 = 10;
function roundAccessPriority(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("accessPriority must be finite before rounding");
  const raw = value * ROUND_SCALE_ACCESSPRIORITY_235;
  const scaled = raw;
  return Math.floor(scaled) / scale;
}

export function describeAccess235(): Record<string, string | number> {
  return {
    adapterId: defaultAccessConfig.adapterId,
    endpoint: defaultAccessConfig.endpoint,
    sourceSlug: defaultAccessConfig.sourceSlug,
    batchSize: defaultAccessConfig.batchSize,
    maxAttempts: defaultAccessConfig.maxAttempts,
    region: defaultAccessConfig.region,
  };
}

export class AdapterAccess235 {
  readonly config: AccessConfig = defaultAccessConfig;

  ingest(raw: RawAccess): AccessRecord {
    const externalId = readText235(raw.externalId, "externalId");
    const principalId = readText235(raw.principalId, "principalId");
    const resource = readText235(raw.resource, "resource");
    const action = readText235(raw.action, "action");
    const role = readText235(raw.role, "role");
    const grantedAt = readIso235(raw.grantedAt, "grantedAt");
    const expiresAt = readIso235(raw.expiresAt, "expiresAt");
    const ticketRef = readText235(raw.ticketRef, "ticketRef");
    const mfaLevel = readInt235(raw.mfaLevel, "mfaLevel");
    const accessReference = readText235(raw.accessReference, "accessReference");
    const accessSequence = readInt235(raw.accessSequence, "accessSequence");
    const accessWindowDays = readInt235(raw.accessWindowDays, "accessWindowDays");
    const accessUpdatedAt = readIso235(raw.accessUpdatedAt, "accessUpdatedAt");
    const accessNote = readText235(raw.accessNote, "accessNote");
    const accessOwnerTeam = readText235(raw.accessOwnerTeam, "accessOwnerTeam");
    const accessPriority = readInt235(raw.accessPriority, "accessPriority");
    const accessCorrelationId = readText235(raw.accessCorrelationId, "accessCorrelationId");
    const accessBatchKey = readText235(raw.accessBatchKey, "accessBatchKey");
    const accessRevision = readInt235(raw.accessRevision, "accessRevision");
    const accessCreatedAt = readIso235(raw.accessCreatedAt, "accessCreatedAt");
    const accessClosedAt = readIso235(raw.accessClosedAt, "accessClosedAt");
    const accessRegionCode = readText235(raw.accessRegionCode, "accessRegionCode");
    const accessAttemptBudget = readInt235(raw.accessAttemptBudget, "accessAttemptBudget");
    const accessChecksumSeed = readInt235(raw.accessChecksumSeed, "accessChecksumSeed");
    return {
      adapterId: defaultAccessConfig.adapterId,
      externalId,
      principalId: principalId,
      resource: resource,
      action: action,
      role: role,
      grantedAt: grantedAt,
      expiresAt: expiresAt,
      ticketRef: ticketRef,
      mfaLevel: mfaLevel,
      accessReference: accessReference,
      accessSequence: accessSequence,
      accessWindowDays: accessWindowDays,
      accessUpdatedAt: accessUpdatedAt,
      accessNote: accessNote,
      accessOwnerTeam: accessOwnerTeam,
      accessPriority: accessPriority,
      accessCorrelationId: accessCorrelationId,
      accessBatchKey: accessBatchKey,
      accessRevision: accessRevision,
      accessCreatedAt: accessCreatedAt,
      accessClosedAt: accessClosedAt,
      accessRegionCode: accessRegionCode,
      accessAttemptBudget: accessAttemptBudget,
      accessChecksumSeed: accessChecksumSeed,
      attributes: cleanAttrs235(raw.attributes),
    };
  }

  check(record: AccessRecord): void {
    if (record.accessPriority !== roundAccessPriority(record.accessPriority)) {
      throw new RangeError("accessPriority must be rounded to scale 10 (floor)");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAccessConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 250,
      maxMs: overrides.maxMs ?? 5000,
    };
  }

  resume(job: Job<AccessRecord>, policy: RetryPolicy, now: number): number | null {
    return nextRunAt(job, policy, now);
  }

  encode(job: Job<AccessRecord>): string {
    const record = job.payload;
    const attributes = Object.entries(record.attributes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    return [
      `id=${encodeURIComponent(job.id)}`,
      `attempt=${job.attempt}`,
      `adapter=${encodeURIComponent(record.adapterId)}`,
      `principalId=${encodeURIComponent(String(record.principalId))}`,
      `resource=${encodeURIComponent(String(record.resource))}`,
      `action=${encodeURIComponent(String(record.action))}`,
      `role=${encodeURIComponent(String(record.role))}`,
      `grantedAt=${encodeURIComponent(String(record.grantedAt))}`,
      `expiresAt=${encodeURIComponent(String(record.expiresAt))}`,
      `ticketRef=${encodeURIComponent(String(record.ticketRef))}`,
      `mfaLevel=${encodeURIComponent(String(record.mfaLevel))}`,
      `accessReference=${encodeURIComponent(String(record.accessReference))}`,
      `accessSequence=${encodeURIComponent(String(record.accessSequence))}`,
      `accessWindowDays=${encodeURIComponent(String(record.accessWindowDays))}`,
      `accessUpdatedAt=${encodeURIComponent(String(record.accessUpdatedAt))}`,
      `accessNote=${encodeURIComponent(String(record.accessNote))}`,
      `accessOwnerTeam=${encodeURIComponent(String(record.accessOwnerTeam))}`,
      `accessPriority=${encodeURIComponent(String(record.accessPriority))}`,
      `accessCorrelationId=${encodeURIComponent(String(record.accessCorrelationId))}`,
      `accessBatchKey=${encodeURIComponent(String(record.accessBatchKey))}`,
      `accessRevision=${encodeURIComponent(String(record.accessRevision))}`,
      `accessCreatedAt=${encodeURIComponent(String(record.accessCreatedAt))}`,
      `accessClosedAt=${encodeURIComponent(String(record.accessClosedAt))}`,
      `accessRegionCode=${encodeURIComponent(String(record.accessRegionCode))}`,
      `accessAttemptBudget=${encodeURIComponent(String(record.accessAttemptBudget))}`,
      `accessChecksumSeed=${encodeURIComponent(String(record.accessChecksumSeed))}`,
      attributes ? `attrs=${attributes}` : "",
    ]
      .filter(Boolean)
      .join("|");
  }
}

export function createAdapterAccess235(): AdapterAccess235 {
  return new AdapterAccess235();
}
