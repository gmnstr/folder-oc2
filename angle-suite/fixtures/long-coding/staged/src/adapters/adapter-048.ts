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
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultWorkflowConfig: WorkflowConfig = {
  adapterId: "adapter-048",
  endpoint: "https://ingest.example.invalid/stepwise-048/workflows",
  sourceSlug: "stepwise-048",
  batchSize: 25,
  maxAttempts: 2,
  region: "workflow-apac",
  ownerTeam: "docs",
};

const ATTRIBUTE_KEY_LIMIT48 = 64;
const ATTRIBUTE_VALUE_LIMIT48 = 384;

function readText48(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt48(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum48(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso48(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs48(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT48) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT48) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const WORKFLOWCREATEDAT_WINDOW_DAYS_48 = 14;
const WORKFLOWCREATEDAT_WINDOW_MS_48 = 14 * 86_400_000;

export function mergeWorkflowConfig48(partial: Partial<WorkflowConfig>): WorkflowConfig {
  return { ...defaultWorkflowConfig, ...partial };
}

export function normalizeWorkflow(raw: RawWorkflow): WorkflowRecord {
  const externalId = readText48(raw.externalId, "externalId");
  const documentId = readText48(raw.documentId, "documentId");
  const workflowKey = readText48(raw.workflowKey, "workflowKey");
  const version = readInt48(raw.version, "version");
  const submittedBy = readText48(raw.submittedBy, "submittedBy");
  const submittedAt = readIso48(raw.submittedAt, "submittedAt");
  const reviewedAt = readIso48(raw.reviewedAt, "reviewedAt");
  const approverRole = readText48(raw.approverRole, "approverRole");
  const checksumHex = readText48(raw.checksumHex, "checksumHex");
  const workflowReference = readText48(raw.workflowReference, "workflowReference");
  const workflowSequence = readInt48(raw.workflowSequence, "workflowSequence");
  const workflowWindowDays = readInt48(raw.workflowWindowDays, "workflowWindowDays");
  const workflowUpdatedAt = readIso48(raw.workflowUpdatedAt, "workflowUpdatedAt");
  const workflowNote = readText48(raw.workflowNote, "workflowNote");
  const workflowOwnerTeam = readText48(raw.workflowOwnerTeam, "workflowOwnerTeam");
  const workflowPriority = readInt48(raw.workflowPriority, "workflowPriority");
  const workflowCorrelationId = readText48(raw.workflowCorrelationId, "workflowCorrelationId");
  const workflowBatchKey = readText48(raw.workflowBatchKey, "workflowBatchKey");
  const workflowRevision = readInt48(raw.workflowRevision, "workflowRevision");
  const workflowCreatedAt = readIso48(raw.workflowCreatedAt, "workflowCreatedAt");
  const workflowClosedAt = readIso48(raw.workflowClosedAt, "workflowClosedAt");
  const workflowRegionCode = readText48(raw.workflowRegionCode, "workflowRegionCode");
  const workflowAttemptBudget = readInt48(raw.workflowAttemptBudget, "workflowAttemptBudget");
  const workflowChecksumSeed = readInt48(raw.workflowChecksumSeed, "workflowChecksumSeed");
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
    attributes: cleanAttrs48(raw.attributes),
  };
}

export function validateWorkflow(record: WorkflowRecord): void {
  const early = Date.parse(record.workflowCreatedAt);
  const late = Date.parse(record.submittedAt);
  if (late < early) {
    throw new RangeError("workflowCreatedAt cannot precede submittedAt");
  }
  if (late - early > WORKFLOWCREATEDAT_WINDOW_MS_48) {
    throw new RangeError("workflowCreatedAt falls outside the allowed window of 14 days");
  }
}

export function retryPolicyForWorkflow(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultWorkflowConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 2500,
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
