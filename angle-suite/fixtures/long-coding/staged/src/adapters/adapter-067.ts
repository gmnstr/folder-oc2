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
  adapterId: "adapter-067",
  endpoint: "https://ingest.example.invalid/permix-067/access-requests",
  sourceSlug: "permix-067",
  batchSize: 25,
  maxAttempts: 3,
  region: "ops-eu",
  ownerTeam: "security-eng",
};

const ATTRIBUTE_KEY_LIMIT67 = 48;
const ATTRIBUTE_VALUE_LIMIT67 = 256;

function readText67(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt67(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum67(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso67(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs67(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT67) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT67) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const MAX_ACCESSWINDOWDAYS_67 = 3;
const MIN_ACCESSWINDOWDAYS_67 = 0;

export function withDefaultsAccess67(raw: Partial<RawAccess>): Partial<RawAccess> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export class AdapterAccess67 {
  readonly config: AccessConfig = defaultAccessConfig;

  ingest(raw: RawAccess): AccessRecord {
    const externalId = readText67(raw.externalId, "externalId");
    const principalId = readText67(raw.principalId, "principalId");
    const resource = readText67(raw.resource, "resource");
    const action = readText67(raw.action, "action");
    const role = readText67(raw.role, "role");
    const grantedAt = readIso67(raw.grantedAt, "grantedAt");
    const expiresAt = readIso67(raw.expiresAt, "expiresAt");
    const ticketRef = readText67(raw.ticketRef, "ticketRef");
    const mfaLevel = readInt67(raw.mfaLevel, "mfaLevel");
    const accessReference = readText67(raw.accessReference, "accessReference");
    const accessSequence = readInt67(raw.accessSequence, "accessSequence");
    const accessWindowDays = readInt67(raw.accessWindowDays, "accessWindowDays");
    const accessUpdatedAt = readIso67(raw.accessUpdatedAt, "accessUpdatedAt");
    const accessNote = readText67(raw.accessNote, "accessNote");
    const accessOwnerTeam = readText67(raw.accessOwnerTeam, "accessOwnerTeam");
    const accessPriority = readInt67(raw.accessPriority, "accessPriority");
    const accessCorrelationId = readText67(raw.accessCorrelationId, "accessCorrelationId");
    const accessBatchKey = readText67(raw.accessBatchKey, "accessBatchKey");
    const accessRevision = readInt67(raw.accessRevision, "accessRevision");
    const accessCreatedAt = readIso67(raw.accessCreatedAt, "accessCreatedAt");
    const accessClosedAt = readIso67(raw.accessClosedAt, "accessClosedAt");
    const accessRegionCode = readText67(raw.accessRegionCode, "accessRegionCode");
    const accessAttemptBudget = readInt67(raw.accessAttemptBudget, "accessAttemptBudget");
    const accessChecksumSeed = readInt67(raw.accessChecksumSeed, "accessChecksumSeed");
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
      attributes: cleanAttrs67(raw.attributes),
    };
  }

  check(record: AccessRecord): void {
    if (record.accessWindowDays > MAX_ACCESSWINDOWDAYS_67) {
      throw new RangeError("accessWindowDays exceeds the configured limit of 3");
    }
    if (record.accessWindowDays < MIN_ACCESSWINDOWDAYS_67) {
      throw new RangeError("accessWindowDays must be at least 0");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAccessConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 200,
      maxMs: overrides.maxMs ?? 3200,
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

export function createAdapterAccess67(): AdapterAccess67 {
  return new AdapterAccess67();
}
