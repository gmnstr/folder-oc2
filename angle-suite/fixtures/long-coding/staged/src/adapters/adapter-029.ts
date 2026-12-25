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
  adapterId: "adapter-029",
  endpoint: "https://ingest.example.invalid/paygrid-029/payrolls",
  sourceSlug: "paygrid-029",
  batchSize: 40,
  maxAttempts: 6,
  region: "nordics-payroll",
  ownerTeam: "finance",
};

const ATTRIBUTE_KEY_LIMIT29 = 64;
const ATTRIBUTE_VALUE_LIMIT29 = 384;

const readText29 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt29 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum29 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso29 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs29 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT29) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT29) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const ALLOWED_PAYROLLREGIONCODE_29: ReadonlySet<string> = new Set(["biweekly","monthly","weekly","semimonthly"]);
function isAllowedPayrollRegionCode(value: string): boolean {
  return ALLOWED_PAYROLLREGIONCODE_29.has(value.toLowerCase());
}

export function describePayroll29(): Record<string, string | number> {
  return {
    adapterId: defaultPayrollConfig.adapterId,
    endpoint: defaultPayrollConfig.endpoint,
    sourceSlug: defaultPayrollConfig.sourceSlug,
    batchSize: defaultPayrollConfig.batchSize,
    maxAttempts: defaultPayrollConfig.maxAttempts,
    region: defaultPayrollConfig.region,
  };
}

export const normalizePayroll = (raw: RawPayroll): PayrollRecord => {
  const externalId = readText29(raw.externalId, "externalId");
  const employeeId = readText29(raw.employeeId, "employeeId");
  const payPeriod = readText29(raw.payPeriod, "payPeriod");
  const hours = readNum29(raw.hours, "hours");
  const hourlyRateCents = readInt29(raw.hourlyRateCents, "hourlyRateCents");
  const overtimeHours = readNum29(raw.overtimeHours, "overtimeHours");
  const costCenter = readText29(raw.costCenter, "costCenter");
  const approvedAt = readIso29(raw.approvedAt, "approvedAt");
  const periodEnd = readIso29(raw.periodEnd, "periodEnd");
  const payrollReference = readText29(raw.payrollReference, "payrollReference");
  const payrollSequence = readInt29(raw.payrollSequence, "payrollSequence");
  const payrollWindowDays = readInt29(raw.payrollWindowDays, "payrollWindowDays");
  const payrollUpdatedAt = readIso29(raw.payrollUpdatedAt, "payrollUpdatedAt");
  const payrollNote = readText29(raw.payrollNote, "payrollNote");
  const payrollOwnerTeam = readText29(raw.payrollOwnerTeam, "payrollOwnerTeam");
  const payrollPriority = readInt29(raw.payrollPriority, "payrollPriority");
  const payrollCorrelationId = readText29(raw.payrollCorrelationId, "payrollCorrelationId");
  const payrollBatchKey = readText29(raw.payrollBatchKey, "payrollBatchKey");
  const payrollRevision = readInt29(raw.payrollRevision, "payrollRevision");
  const payrollCreatedAt = readIso29(raw.payrollCreatedAt, "payrollCreatedAt");
  const payrollClosedAt = readIso29(raw.payrollClosedAt, "payrollClosedAt");
  const payrollRegionCode = readText29(raw.payrollRegionCode, "payrollRegionCode");
  const payrollAttemptBudget = readInt29(raw.payrollAttemptBudget, "payrollAttemptBudget");
  const payrollChecksumSeed = readInt29(raw.payrollChecksumSeed, "payrollChecksumSeed");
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
    payrollCorrelationId: payrollCorrelationId,
    payrollBatchKey: payrollBatchKey,
    payrollRevision: payrollRevision,
    payrollCreatedAt: payrollCreatedAt,
    payrollClosedAt: payrollClosedAt,
    payrollRegionCode: payrollRegionCode,
    payrollAttemptBudget: payrollAttemptBudget,
    payrollChecksumSeed: payrollChecksumSeed,
    attributes: cleanAttrs29(raw.attributes),
  };
};

export const validatePayroll = (record: PayrollRecord): void => {
  if (!isAllowedPayrollRegionCode(record.payrollRegionCode)) {
    throw new RangeError("payrollRegionCode value is not in the supported allowlist: biweekly, monthly, weekly, semimonthly");
  }
};

export const retryPolicyForPayroll = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultPayrollConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 50,
    maxMs: overrides.maxMs ?? 1800,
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
