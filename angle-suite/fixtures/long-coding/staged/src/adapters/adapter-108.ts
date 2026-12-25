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
  adapterId: "adapter-108",
  endpoint: "https://ingest.example.invalid/docline-108/workflows",
  sourceSlug: "docline-108",
  batchSize: 120,
  maxAttempts: 2,
  region: "workflow-apac",
  ownerTeam: "docs",
};

const ATTRIBUTE_KEY_LIMIT108 = 72;
const ATTRIBUTE_VALUE_LIMIT108 = 512;

function readText108(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt108(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum108(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso108(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs108(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT108) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT108) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_WORKFLOWATTEMPTBUDGET_108 = 1000;
function roundWorkflowAttemptBudget(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("workflowAttemptBudget must be finite before rounding");
  const raw = value * ROUND_SCALE_WORKFLOWATTEMPTBUDGET_108;
  const scaled = raw;
  return Math.round(scaled / 2) * 2 / scale;
}

export function describeWorkflow108(): Record<string, string | number> {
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
  const externalId = readText108(raw.externalId, "externalId");
  const documentId = readText108(raw.documentId, "documentId");
  const workflowKey = readText108(raw.workflowKey, "workflowKey");
  const version = readInt108(raw.version, "version");
  const submittedBy = readText108(raw.submittedBy, "submittedBy");
  const submittedAt = readIso108(raw.submittedAt, "submittedAt");
  const reviewedAt = readIso108(raw.reviewedAt, "reviewedAt");
  const approverRole = readText108(raw.approverRole, "approverRole");
  const checksumHex = readText108(raw.checksumHex, "checksumHex");
  const workflowReference = readText108(raw.workflowReference, "workflowReference");
  const workflowSequence = readInt108(raw.workflowSequence, "workflowSequence");
  const workflowWindowDays = readInt108(raw.workflowWindowDays, "workflowWindowDays");
  const workflowUpdatedAt = readIso108(raw.workflowUpdatedAt, "workflowUpdatedAt");
  const workflowNote = readText108(raw.workflowNote, "workflowNote");
  const workflowOwnerTeam = readText108(raw.workflowOwnerTeam, "workflowOwnerTeam");
  const workflowPriority = readInt108(raw.workflowPriority, "workflowPriority");
  const workflowCorrelationId = readText108(raw.workflowCorrelationId, "workflowCorrelationId");
  const workflowBatchKey = readText108(raw.workflowBatchKey, "workflowBatchKey");
  const workflowRevision = readInt108(raw.workflowRevision, "workflowRevision");
  const workflowCreatedAt = readIso108(raw.workflowCreatedAt, "workflowCreatedAt");
  const workflowClosedAt = readIso108(raw.workflowClosedAt, "workflowClosedAt");
  const workflowRegionCode = readText108(raw.workflowRegionCode, "workflowRegionCode");
  const workflowAttemptBudget = readInt108(raw.workflowAttemptBudget, "workflowAttemptBudget");
  const workflowChecksumSeed = readInt108(raw.workflowChecksumSeed, "workflowChecksumSeed");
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
    attributes: cleanAttrs108(raw.attributes),
  };
}

export function validateWorkflow(record: WorkflowRecord): void {
  if (record.workflowAttemptBudget !== roundWorkflowAttemptBudget(record.workflowAttemptBudget)) {
    throw new RangeError("workflowAttemptBudget must be rounded to scale 1000 (half-even)");
  }
}

export function retryPolicyForWorkflow(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultWorkflowConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 50,
    maxMs: overrides.maxMs ?? 3200,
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
