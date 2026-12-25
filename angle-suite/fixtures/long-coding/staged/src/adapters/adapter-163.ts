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
  adapterId: "adapter-163",
  endpoint: "https://ingest.example.invalid/vaultgrant-163/access-requests",
  sourceSlug: "vaultgrant-163",
  batchSize: 200,
  maxAttempts: 4,
  region: "identity-global",
  ownerTeam: "security-eng",
};

const ATTRIBUTE_KEY_LIMIT163 = 64;
const ATTRIBUTE_VALUE_LIMIT163 = 256;

function readText163(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt163(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum163(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso163(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs163(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT163) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT163) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_RESOURCE_163: ReadonlySet<string> = new Set(["rotate","read","write","deploy","approve"]);
function isAllowedResource(value: string): boolean {
  return ALLOWED_RESOURCE_163.has(value.toUpperCase());
}

export function describeAccess163(): Record<string, string | number> {
  return {
    adapterId: defaultAccessConfig.adapterId,
    endpoint: defaultAccessConfig.endpoint,
    sourceSlug: defaultAccessConfig.sourceSlug,
    batchSize: defaultAccessConfig.batchSize,
    maxAttempts: defaultAccessConfig.maxAttempts,
    region: defaultAccessConfig.region,
  };
}

export class AdapterAccess163 {
  readonly config: AccessConfig = defaultAccessConfig;

  ingest(raw: RawAccess): AccessRecord {
    const externalId = readText163(raw.externalId, "externalId");
    const principalId = readText163(raw.principalId, "principalId");
    const resource = readText163(raw.resource, "resource");
    const action = readText163(raw.action, "action");
    const role = readText163(raw.role, "role");
    const grantedAt = readIso163(raw.grantedAt, "grantedAt");
    const expiresAt = readIso163(raw.expiresAt, "expiresAt");
    const ticketRef = readText163(raw.ticketRef, "ticketRef");
    const mfaLevel = readInt163(raw.mfaLevel, "mfaLevel");
    const accessReference = readText163(raw.accessReference, "accessReference");
    const accessSequence = readInt163(raw.accessSequence, "accessSequence");
    const accessWindowDays = readInt163(raw.accessWindowDays, "accessWindowDays");
    const accessUpdatedAt = readIso163(raw.accessUpdatedAt, "accessUpdatedAt");
    const accessNote = readText163(raw.accessNote, "accessNote");
    const accessOwnerTeam = readText163(raw.accessOwnerTeam, "accessOwnerTeam");
    const accessPriority = readInt163(raw.accessPriority, "accessPriority");
    const accessCorrelationId = readText163(raw.accessCorrelationId, "accessCorrelationId");
    const accessBatchKey = readText163(raw.accessBatchKey, "accessBatchKey");
    const accessRevision = readInt163(raw.accessRevision, "accessRevision");
    const accessCreatedAt = readIso163(raw.accessCreatedAt, "accessCreatedAt");
    const accessClosedAt = readIso163(raw.accessClosedAt, "accessClosedAt");
    const accessRegionCode = readText163(raw.accessRegionCode, "accessRegionCode");
    const accessAttemptBudget = readInt163(raw.accessAttemptBudget, "accessAttemptBudget");
    const accessChecksumSeed = readInt163(raw.accessChecksumSeed, "accessChecksumSeed");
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
      attributes: cleanAttrs163(raw.attributes),
    };
  }

  check(record: AccessRecord): void {
    if (!isAllowedResource(record.resource)) {
      throw new RangeError("resource value is not in the supported allowlist: rotate, read, write, deploy, approve");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAccessConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 75,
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

export function createAdapterAccess163(): AdapterAccess163 {
  return new AdapterAccess163();
}
