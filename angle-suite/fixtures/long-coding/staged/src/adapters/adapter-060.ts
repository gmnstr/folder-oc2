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
  adapterId: "adapter-060",
  endpoint: "https://ingest.example.invalid/docline-060/workflows",
  sourceSlug: "docline-060",
  batchSize: 200,
  maxAttempts: 4,
  region: "workflow-eu",
  ownerTeam: "compliance",
};

const ATTRIBUTE_KEY_LIMIT60 = 48;
const ATTRIBUTE_VALUE_LIMIT60 = 384;

function readText60(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt60(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum60(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso60(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs60(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT60) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT60) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const FLOOR_WORKFLOWATTEMPTBUDGET_60 = 1;
const CEILING_WORKFLOWATTEMPTBUDGET_60 = 4;

export function describeWorkflow60(): Record<string, string | number> {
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
  const externalId = readText60(raw.externalId, "externalId");
  const documentId = readText60(raw.documentId, "documentId");
  const workflowKey = readText60(raw.workflowKey, "workflowKey");
  const version = readInt60(raw.version, "version");
  const submittedBy = readText60(raw.submittedBy, "submittedBy");
  const submittedAt = readIso60(raw.submittedAt, "submittedAt");
  const reviewedAt = readIso60(raw.reviewedAt, "reviewedAt");
  const approverRole = readText60(raw.approverRole, "approverRole");
  const checksumHex = readText60(raw.checksumHex, "checksumHex");
  const workflowReference = readText60(raw.workflowReference, "workflowReference");
  const workflowSequence = readInt60(raw.workflowSequence, "workflowSequence");
  const workflowWindowDays = readInt60(raw.workflowWindowDays, "workflowWindowDays");
  const workflowUpdatedAt = readIso60(raw.workflowUpdatedAt, "workflowUpdatedAt");
  const workflowNote = readText60(raw.workflowNote, "workflowNote");
  const workflowOwnerTeam = readText60(raw.workflowOwnerTeam, "workflowOwnerTeam");
  const workflowPriority = readInt60(raw.workflowPriority, "workflowPriority");
  const workflowCorrelationId = readText60(raw.workflowCorrelationId, "workflowCorrelationId");
  const workflowBatchKey = readText60(raw.workflowBatchKey, "workflowBatchKey");
  const workflowRevision = readInt60(raw.workflowRevision, "workflowRevision");
  const workflowCreatedAt = readIso60(raw.workflowCreatedAt, "workflowCreatedAt");
  const workflowClosedAt = readIso60(raw.workflowClosedAt, "workflowClosedAt");
  const workflowRegionCode = readText60(raw.workflowRegionCode, "workflowRegionCode");
  const workflowAttemptBudget = readInt60(raw.workflowAttemptBudget, "workflowAttemptBudget");
  const workflowChecksumSeed = readInt60(raw.workflowChecksumSeed, "workflowChecksumSeed");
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
    attributes: cleanAttrs60(raw.attributes),
  };
}

export function validateWorkflow(record: WorkflowRecord): void {
  if (record.workflowAttemptBudget < FLOOR_WORKFLOWATTEMPTBUDGET_60) {
    throw new RangeError("workflowAttemptBudget is below the configured limit floor of 1");
  }
  if (record.workflowAttemptBudget > CEILING_WORKFLOWATTEMPTBUDGET_60) {
    throw new RangeError("workflowAttemptBudget exceeds the configured ceiling");
  }
}

export function retryPolicyForWorkflow(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultWorkflowConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 5000,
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
