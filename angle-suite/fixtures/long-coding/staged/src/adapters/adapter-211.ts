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
  adapterId: "adapter-211",
  endpoint: "https://ingest.example.invalid/vaultgrant-211/access-requests",
  sourceSlug: "vaultgrant-211",
  batchSize: 200,
  maxAttempts: 2,
  region: "ops-us",
  ownerTeam: "audit",
};

const ATTRIBUTE_KEY_LIMIT211 = 48;
const ATTRIBUTE_VALUE_LIMIT211 = 384;

function readText211(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt211(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum211(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso211(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs211(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT211) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT211) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function checksum211(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("resource contains an unsupported character");
    total += code * ((pos % 7) + 1);
  }
  return total % 97;
}

function validateResourceChecksum(value: string): void {
  if (!new RegExp("^[A-Z]{2,6}[0-9]{3,8}-[0-9]{2}$").test(value)) {
    throw new RangeError("resource is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum211(payload!) !== Number(digits)) {
    throw new RangeError("resource checksum check failed (expected modulus 97)");
  }
}

export function describeAccess211(): Record<string, string | number> {
  return {
    adapterId: defaultAccessConfig.adapterId,
    endpoint: defaultAccessConfig.endpoint,
    sourceSlug: defaultAccessConfig.sourceSlug,
    batchSize: defaultAccessConfig.batchSize,
    maxAttempts: defaultAccessConfig.maxAttempts,
    region: defaultAccessConfig.region,
  };
}

export class AdapterAccess211 {
  readonly config: AccessConfig = defaultAccessConfig;

  ingest(raw: RawAccess): AccessRecord {
    const externalId = readText211(raw.externalId, "externalId");
    const principalId = readText211(raw.principalId, "principalId");
    const resource = readText211(raw.resource, "resource");
    const action = readText211(raw.action, "action");
    const role = readText211(raw.role, "role");
    const grantedAt = readIso211(raw.grantedAt, "grantedAt");
    const expiresAt = readIso211(raw.expiresAt, "expiresAt");
    const ticketRef = readText211(raw.ticketRef, "ticketRef");
    const mfaLevel = readInt211(raw.mfaLevel, "mfaLevel");
    const accessReference = readText211(raw.accessReference, "accessReference");
    const accessSequence = readInt211(raw.accessSequence, "accessSequence");
    const accessWindowDays = readInt211(raw.accessWindowDays, "accessWindowDays");
    const accessUpdatedAt = readIso211(raw.accessUpdatedAt, "accessUpdatedAt");
    const accessNote = readText211(raw.accessNote, "accessNote");
    const accessOwnerTeam = readText211(raw.accessOwnerTeam, "accessOwnerTeam");
    const accessPriority = readInt211(raw.accessPriority, "accessPriority");
    const accessCorrelationId = readText211(raw.accessCorrelationId, "accessCorrelationId");
    const accessBatchKey = readText211(raw.accessBatchKey, "accessBatchKey");
    const accessRevision = readInt211(raw.accessRevision, "accessRevision");
    const accessCreatedAt = readIso211(raw.accessCreatedAt, "accessCreatedAt");
    const accessClosedAt = readIso211(raw.accessClosedAt, "accessClosedAt");
    const accessRegionCode = readText211(raw.accessRegionCode, "accessRegionCode");
    const accessAttemptBudget = readInt211(raw.accessAttemptBudget, "accessAttemptBudget");
    const accessChecksumSeed = readInt211(raw.accessChecksumSeed, "accessChecksumSeed");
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
      attributes: cleanAttrs211(raw.attributes),
    };
  }

  check(record: AccessRecord): void {
    validateResourceChecksum(record.resource);
    if (record.resource.length < 5) throw new RangeError("resource is too short for checksum verification");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAccessConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 50,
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

export function createAdapterAccess211(): AdapterAccess211 {
  return new AdapterAccess211();
}
