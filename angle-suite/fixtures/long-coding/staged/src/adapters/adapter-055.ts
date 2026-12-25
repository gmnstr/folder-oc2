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
  adapterId: "adapter-055",
  endpoint: "https://ingest.example.invalid/vaultgrant-055/access-requests",
  sourceSlug: "vaultgrant-055",
  batchSize: 40,
  maxAttempts: 6,
  region: "sandbox",
  ownerTeam: "audit",
};

const ATTRIBUTE_KEY_LIMIT55 = 64;
const ATTRIBUTE_VALUE_LIMIT55 = 512;

function readText55(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt55(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum55(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso55(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs55(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT55) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT55) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const GRANTEDAT_WINDOW_DAYS_55 = 45;
const GRANTEDAT_WINDOW_MS_55 = 45 * 86_400_000;

export function describeAccess55(): Record<string, string | number> {
  return {
    adapterId: defaultAccessConfig.adapterId,
    endpoint: defaultAccessConfig.endpoint,
    sourceSlug: defaultAccessConfig.sourceSlug,
    batchSize: defaultAccessConfig.batchSize,
    maxAttempts: defaultAccessConfig.maxAttempts,
    region: defaultAccessConfig.region,
  };
}

export class AdapterAccess55 {
  readonly config: AccessConfig = defaultAccessConfig;

  ingest(raw: RawAccess): AccessRecord {
    const externalId = readText55(raw.externalId, "externalId");
    const principalId = readText55(raw.principalId, "principalId");
    const resource = readText55(raw.resource, "resource");
    const action = readText55(raw.action, "action");
    const role = readText55(raw.role, "role");
    const grantedAt = readIso55(raw.grantedAt, "grantedAt");
    const expiresAt = readIso55(raw.expiresAt, "expiresAt");
    const ticketRef = readText55(raw.ticketRef, "ticketRef");
    const mfaLevel = readInt55(raw.mfaLevel, "mfaLevel");
    const accessReference = readText55(raw.accessReference, "accessReference");
    const accessSequence = readInt55(raw.accessSequence, "accessSequence");
    const accessWindowDays = readInt55(raw.accessWindowDays, "accessWindowDays");
    const accessUpdatedAt = readIso55(raw.accessUpdatedAt, "accessUpdatedAt");
    const accessNote = readText55(raw.accessNote, "accessNote");
    const accessOwnerTeam = readText55(raw.accessOwnerTeam, "accessOwnerTeam");
    const accessPriority = readInt55(raw.accessPriority, "accessPriority");
    const accessCorrelationId = readText55(raw.accessCorrelationId, "accessCorrelationId");
    const accessBatchKey = readText55(raw.accessBatchKey, "accessBatchKey");
    const accessRevision = readInt55(raw.accessRevision, "accessRevision");
    const accessCreatedAt = readIso55(raw.accessCreatedAt, "accessCreatedAt");
    const accessClosedAt = readIso55(raw.accessClosedAt, "accessClosedAt");
    const accessRegionCode = readText55(raw.accessRegionCode, "accessRegionCode");
    const accessAttemptBudget = readInt55(raw.accessAttemptBudget, "accessAttemptBudget");
    const accessChecksumSeed = readInt55(raw.accessChecksumSeed, "accessChecksumSeed");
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
      attributes: cleanAttrs55(raw.attributes),
    };
  }

  check(record: AccessRecord): void {
    const early = Date.parse(record.expiresAt);
    const late = Date.parse(record.grantedAt);
    if (late < early) {
      throw new RangeError("grantedAt cannot precede expiresAt");
    }
    if (late - early > GRANTEDAT_WINDOW_MS_55) {
      throw new RangeError("grantedAt falls outside the allowed window of 45 days");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAccessConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 200,
      maxMs: overrides.maxMs ?? 1800,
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

export function createAdapterAccess55(): AdapterAccess55 {
  return new AdapterAccess55();
}
