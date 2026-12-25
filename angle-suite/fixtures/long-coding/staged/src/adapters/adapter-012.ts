import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface WorkflowConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawWorkflow {
  readonly externalId: string;
  readonly documentId: string;
  readonly workflowKey: string;
  readonly version: number;
  readonly submittedBy: string;
  readonly submittedAt: string;
  readonly reviewedAt: string;
  readonly approverRole: string;
  readonly checksumHex: string;
  readonly workflowReference: string;
  readonly workflowSequence: number;
  readonly workflowWindowDays: number;
  readonly workflowUpdatedAt: string;
  readonly workflowNote: string;
  readonly workflowOwnerTeam: string;
  readonly workflowPriority: number;
  readonly workflowCorrelationId: string;
  readonly workflowBatchKey: string;
  readonly workflowRevision: number;
  readonly workflowCreatedAt: string;
  readonly workflowClosedAt: string;
  readonly workflowRegionCode: string;
  readonly workflowAttemptBudget: number;
  readonly workflowChecksumSeed: number;
  readonly idempotencyKey?: string;
  readonly attributes?: Record<string, string>;
}

export interface WorkflowRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly documentId: string;
  readonly workflowKey: string;
  readonly version: number;
  readonly submittedBy: string;
  readonly submittedAt: string;
  readonly reviewedAt: string;
  readonly approverRole: string;
  readonly checksumHex: string;
  readonly workflowReference: string;
  readonly workflowSequence: number;
  readonly workflowWindowDays: number;
  readonly workflowUpdatedAt: string;
  readonly workflowNote: string;
  readonly workflowOwnerTeam: string;
  readonly workflowPriority: number;
  readonly workflowCorrelationId: string;
  readonly workflowBatchKey: string;
  readonly workflowRevision: number;
  readonly workflowCreatedAt: string;
  readonly workflowClosedAt: string;
  readonly workflowRegionCode: string;
  readonly workflowAttemptBudget: number;
  readonly workflowChecksumSeed: number;
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultWorkflowConfig: WorkflowConfig = {
  adapterId: "adapter-012",
  endpoint: "https://ingest.example.invalid/flowgate-012/workflows",
  sourceSlug: "flowgate-012",
  batchSize: 200,
  maxAttempts: 6,
  region: "sandbox",
  ownerTeam: "workflow-core",
};

const ATTRIBUTE_KEY_LIMIT12 = 72;
const ATTRIBUTE_VALUE_LIMIT12 = 256;

function readText12(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt12(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum12(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso12(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs12(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT12) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT12) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey12(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes("/")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeWorkflow12(records: readonly RawWorkflow[]): RawWorkflow[] {
  const seen = new Set<string>();
  const unique: RawWorkflow[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey12(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function describeWorkflow12(): Record<string, string | number> {
  return {
    adapterId: defaultWorkflowConfig.adapterId,
    endpoint: defaultWorkflowConfig.endpoint,
    sourceSlug: defaultWorkflowConfig.sourceSlug,
    batchSize: defaultWorkflowConfig.batchSize,
    maxAttempts: defaultWorkflowConfig.maxAttempts,
    region: defaultWorkflowConfig.region,
  };
}

export function normalizeWorkflow(raw: RawWorkflow): WorkflowRecord {
  const externalId = readText12(raw.externalId, "externalId");
  const documentId = readText12(raw.documentId, "documentId");
  const workflowKey = readText12(raw.workflowKey, "workflowKey");
  const version = readInt12(raw.version, "version");
  const submittedBy = readText12(raw.submittedBy, "submittedBy");
  const submittedAt = readIso12(raw.submittedAt, "submittedAt");
  const reviewedAt = readIso12(raw.reviewedAt, "reviewedAt");
  const approverRole = readText12(raw.approverRole, "approverRole");
  const checksumHex = readText12(raw.checksumHex, "checksumHex");
  const workflowReference = readText12(raw.workflowReference, "workflowReference");
  const workflowSequence = readInt12(raw.workflowSequence, "workflowSequence");
  const workflowWindowDays = readInt12(raw.workflowWindowDays, "workflowWindowDays");
  const workflowUpdatedAt = readIso12(raw.workflowUpdatedAt, "workflowUpdatedAt");
  const workflowNote = readText12(raw.workflowNote, "workflowNote");
  const workflowOwnerTeam = readText12(raw.workflowOwnerTeam, "workflowOwnerTeam");
  const workflowPriority = readInt12(raw.workflowPriority, "workflowPriority");
  const workflowCorrelationId = readText12(raw.workflowCorrelationId, "workflowCorrelationId");
  const workflowBatchKey = readText12(raw.workflowBatchKey, "workflowBatchKey");
  const workflowRevision = readInt12(raw.workflowRevision, "workflowRevision");
  const workflowCreatedAt = readIso12(raw.workflowCreatedAt, "workflowCreatedAt");
  const workflowClosedAt = readIso12(raw.workflowClosedAt, "workflowClosedAt");
  const workflowRegionCode = readText12(raw.workflowRegionCode, "workflowRegionCode");
  const workflowAttemptBudget = readInt12(raw.workflowAttemptBudget, "workflowAttemptBudget");
  const workflowChecksumSeed = readInt12(raw.workflowChecksumSeed, "workflowChecksumSeed");
  return {
    adapterId: defaultWorkflowConfig.adapterId,
    externalId,
    documentId: documentId,
    workflowKey: workflowKey,
    version: version,
    submittedBy: submittedBy,
    submittedAt: submittedAt,
    reviewedAt: reviewedAt,
    approverRole: approverRole,
    checksumHex: checksumHex,
    workflowReference: workflowReference,
    workflowSequence: workflowSequence,
    workflowWindowDays: workflowWindowDays,
    workflowUpdatedAt: workflowUpdatedAt,
    workflowNote: workflowNote,
    workflowOwnerTeam: workflowOwnerTeam,
    workflowPriority: workflowPriority,
    workflowCorrelationId: workflowCorrelationId,
    workflowBatchKey: workflowBatchKey,
    workflowRevision: workflowRevision,
    workflowCreatedAt: workflowCreatedAt,
    workflowClosedAt: workflowClosedAt,
    workflowRegionCode: workflowRegionCode,
    workflowAttemptBudget: workflowAttemptBudget,
    workflowChecksumSeed: workflowChecksumSeed,
    idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey12(raw.idempotencyKey),
    attributes: cleanAttrs12(raw.attributes),
  };
}

export function validateWorkflow(record: WorkflowRecord): void {
  const dedupeKey = requireIdempotencyKey12(record.idempotencyKey ?? undefined);
  if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
}

export function retryPolicyForWorkflow(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultWorkflowConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 150,
    maxMs: overrides.maxMs ?? 7500,
  };
}

export function scheduleWorkflowRetry(job: Job<WorkflowRecord>, policy: RetryPolicy, now: number): number | null {
  return nextRunAt(job, policy, now);
}

export function serializeWorkflow(job: Job<WorkflowRecord>): string {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `documentId=${encodeURIComponent(String(record.documentId))}`,
    `workflowKey=${encodeURIComponent(String(record.workflowKey))}`,
    `version=${encodeURIComponent(String(record.version))}`,
    `submittedBy=${encodeURIComponent(String(record.submittedBy))}`,
    `submittedAt=${encodeURIComponent(String(record.submittedAt))}`,
    `reviewedAt=${encodeURIComponent(String(record.reviewedAt))}`,
    `approverRole=${encodeURIComponent(String(record.approverRole))}`,
    `checksumHex=${encodeURIComponent(String(record.checksumHex))}`,
    `workflowReference=${encodeURIComponent(String(record.workflowReference))}`,
    `workflowSequence=${encodeURIComponent(String(record.workflowSequence))}`,
    `workflowWindowDays=${encodeURIComponent(String(record.workflowWindowDays))}`,
    `workflowUpdatedAt=${encodeURIComponent(String(record.workflowUpdatedAt))}`,
    `workflowNote=${encodeURIComponent(String(record.workflowNote))}`,
    `workflowOwnerTeam=${encodeURIComponent(String(record.workflowOwnerTeam))}`,
    `workflowPriority=${encodeURIComponent(String(record.workflowPriority))}`,
    `workflowCorrelationId=${encodeURIComponent(String(record.workflowCorrelationId))}`,
    `workflowBatchKey=${encodeURIComponent(String(record.workflowBatchKey))}`,
    `workflowRevision=${encodeURIComponent(String(record.workflowRevision))}`,
    `workflowCreatedAt=${encodeURIComponent(String(record.workflowCreatedAt))}`,
    `workflowClosedAt=${encodeURIComponent(String(record.workflowClosedAt))}`,
    `workflowRegionCode=${encodeURIComponent(String(record.workflowRegionCode))}`,
    `workflowAttemptBudget=${encodeURIComponent(String(record.workflowAttemptBudget))}`,
    `workflowChecksumSeed=${encodeURIComponent(String(record.workflowChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
}
