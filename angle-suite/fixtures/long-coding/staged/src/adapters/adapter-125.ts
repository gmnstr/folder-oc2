import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface PayrollConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawPayroll {
  readonly externalId: string;
  readonly employeeId: string;
  readonly payPeriod: string;
  readonly hours: number;
  readonly hourlyRateCents: number;
  readonly overtimeHours: number;
  readonly costCenter: string;
  readonly approvedAt: string;
  readonly periodEnd: string;
  readonly payrollReference: string;
  readonly payrollSequence: number;
  readonly payrollWindowDays: number;
  readonly payrollUpdatedAt: string;
  readonly payrollNote: string;
  readonly payrollOwnerTeam: string;
  readonly payrollPriority: number;
  readonly payrollCorrelationId: string;
  readonly payrollBatchKey: string;
  readonly payrollRevision: number;
  readonly payrollCreatedAt: string;
  readonly payrollClosedAt: string;
  readonly payrollRegionCode: string;
  readonly payrollAttemptBudget: number;
  readonly payrollChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface PayrollRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly employeeId: string;
  readonly payPeriod: string;
  readonly hours: number;
  readonly hourlyRateCents: number;
  readonly overtimeHours: number;
  readonly costCenter: string;
  readonly approvedAt: string;
  readonly periodEnd: string;
  readonly payrollReference: string;
  readonly payrollSequence: number;
  readonly payrollWindowDays: number;
  readonly payrollUpdatedAt: string;
  readonly payrollNote: string;
  readonly payrollOwnerTeam: string;
  readonly payrollPriority: number;
  readonly payrollCorrelationId: string;
  readonly payrollBatchKey: string;
  readonly payrollRevision: number;
  readonly payrollCreatedAt: string;
  readonly payrollClosedAt: string;
  readonly payrollRegionCode: string;
  readonly payrollAttemptBudget: number;
  readonly payrollChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultPayrollConfig: PayrollConfig = {
  adapterId: "adapter-125",
  endpoint: "https://ingest.example.invalid/ledgerpay-125/payrolls",
  sourceSlug: "ledgerpay-125",
  batchSize: 25,
  maxAttempts: 2,
  region: "uk-payroll",
  ownerTeam: "finance",
};

const ATTRIBUTE_KEY_LIMIT125 = 48;
const ATTRIBUTE_VALUE_LIMIT125 = 512;

const readText125 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt125 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum125 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso125 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs125 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT125) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT125) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

function canonicalPayrollCorrelationId(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0 || trimmed.length > 80) {
    throw new RangeError("payrollCorrelationId has an invalid canonical length");
  }
  return trimmed.toUpperCase();
}

export function isRetryablePayroll125(job: Job<PayrollRecord>): boolean {
  return job.attempt < retryPolicyForPayroll().maxAttempts && job.attempt >= 1;
}

export const normalizePayroll = (raw: RawPayroll): PayrollRecord => {
  const externalId = readText125(raw.externalId, "externalId");
  const employeeId = readText125(raw.employeeId, "employeeId");
  const payPeriod = readText125(raw.payPeriod, "payPeriod");
  const hours = readNum125(raw.hours, "hours");
  const hourlyRateCents = readInt125(raw.hourlyRateCents, "hourlyRateCents");
  const overtimeHours = readNum125(raw.overtimeHours, "overtimeHours");
  const costCenter = readText125(raw.costCenter, "costCenter");
  const approvedAt = readIso125(raw.approvedAt, "approvedAt");
  const periodEnd = readIso125(raw.periodEnd, "periodEnd");
  const payrollReference = readText125(raw.payrollReference, "payrollReference");
  const payrollSequence = readInt125(raw.payrollSequence, "payrollSequence");
  const payrollWindowDays = readInt125(raw.payrollWindowDays, "payrollWindowDays");
  const payrollUpdatedAt = readIso125(raw.payrollUpdatedAt, "payrollUpdatedAt");
  const payrollNote = readText125(raw.payrollNote, "payrollNote");
  const payrollOwnerTeam = readText125(raw.payrollOwnerTeam, "payrollOwnerTeam");
  const payrollPriority = readInt125(raw.payrollPriority, "payrollPriority");
  const payrollCorrelationId = readText125(raw.payrollCorrelationId, "payrollCorrelationId");
  const payrollBatchKey = readText125(raw.payrollBatchKey, "payrollBatchKey");
  const payrollRevision = readInt125(raw.payrollRevision, "payrollRevision");
  const payrollCreatedAt = readIso125(raw.payrollCreatedAt, "payrollCreatedAt");
  const payrollClosedAt = readIso125(raw.payrollClosedAt, "payrollClosedAt");
  const payrollRegionCode = readText125(raw.payrollRegionCode, "payrollRegionCode");
  const payrollAttemptBudget = readInt125(raw.payrollAttemptBudget, "payrollAttemptBudget");
  const payrollChecksumSeed = readInt125(raw.payrollChecksumSeed, "payrollChecksumSeed");
  return {
    adapterId: defaultPayrollConfig.adapterId,
    externalId,
    employeeId: employeeId,
    payPeriod: payPeriod,
    hours: hours,
    hourlyRateCents: hourlyRateCents,
    overtimeHours: overtimeHours,
    costCenter: costCenter,
    approvedAt: approvedAt,
    periodEnd: periodEnd,
    payrollReference: payrollReference,
    payrollSequence: payrollSequence,
    payrollWindowDays: payrollWindowDays,
    payrollUpdatedAt: payrollUpdatedAt,
    payrollNote: payrollNote,
    payrollOwnerTeam: payrollOwnerTeam,
    payrollPriority: payrollPriority,
    payrollCorrelationId: canonicalPayrollCorrelationId(raw.payrollCorrelationId),
    payrollBatchKey: payrollBatchKey,
    payrollRevision: payrollRevision,
    payrollCreatedAt: payrollCreatedAt,
    payrollClosedAt: payrollClosedAt,
    payrollRegionCode: payrollRegionCode,
    payrollAttemptBudget: payrollAttemptBudget,
    payrollChecksumSeed: payrollChecksumSeed,
    attributes: cleanAttrs125(raw.attributes),
  };
};

export const validatePayroll = (record: PayrollRecord): void => {
  if (record.payrollCorrelationId !== canonicalPayrollCorrelationId(record.payrollCorrelationId)) {
    throw new RangeError("payrollCorrelationId is not canonicalized");
  }
};

export const retryPolicyForPayroll = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultPayrollConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 150,
    maxMs: overrides.maxMs ?? 3200,
  };
};

export const schedulePayrollRetry = (job: Job<PayrollRecord>, policy: RetryPolicy, now: number): number | null =>
  nextRunAt(job, policy, now);

export const serializePayroll = (job: Job<PayrollRecord>): string => {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `employeeId=${encodeURIComponent(String(record.employeeId))}`,
    `payPeriod=${encodeURIComponent(String(record.payPeriod))}`,
    `hours=${encodeURIComponent(String(record.hours))}`,
    `hourlyRateCents=${encodeURIComponent(String(record.hourlyRateCents))}`,
    `overtimeHours=${encodeURIComponent(String(record.overtimeHours))}`,
    `costCenter=${encodeURIComponent(String(record.costCenter))}`,
    `approvedAt=${encodeURIComponent(String(record.approvedAt))}`,
    `periodEnd=${encodeURIComponent(String(record.periodEnd))}`,
    `payrollReference=${encodeURIComponent(String(record.payrollReference))}`,
    `payrollSequence=${encodeURIComponent(String(record.payrollSequence))}`,
    `payrollWindowDays=${encodeURIComponent(String(record.payrollWindowDays))}`,
    `payrollUpdatedAt=${encodeURIComponent(String(record.payrollUpdatedAt))}`,
    `payrollNote=${encodeURIComponent(String(record.payrollNote))}`,
    `payrollOwnerTeam=${encodeURIComponent(String(record.payrollOwnerTeam))}`,
    `payrollPriority=${encodeURIComponent(String(record.payrollPriority))}`,
    `payrollCorrelationId=${encodeURIComponent(String(record.payrollCorrelationId))}`,
    `payrollBatchKey=${encodeURIComponent(String(record.payrollBatchKey))}`,
    `payrollRevision=${encodeURIComponent(String(record.payrollRevision))}`,
    `payrollCreatedAt=${encodeURIComponent(String(record.payrollCreatedAt))}`,
    `payrollClosedAt=${encodeURIComponent(String(record.payrollClosedAt))}`,
    `payrollRegionCode=${encodeURIComponent(String(record.payrollRegionCode))}`,
    `payrollAttemptBudget=${encodeURIComponent(String(record.payrollAttemptBudget))}`,
    `payrollChecksumSeed=${encodeURIComponent(String(record.payrollChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
};
