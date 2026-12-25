import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface InvoiceConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawInvoice {
  readonly externalId: string;
  readonly customerId: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly issuedAt: string;
  readonly dueAt: string;
  readonly taxRegion: string;
  readonly invoiceNumber: string;
  readonly discountBasisPoints: number;
  readonly invoiceReference: string;
  readonly invoiceSequence: number;
  readonly invoiceWindowDays: number;
  readonly invoiceUpdatedAt: string;
  readonly invoiceNote: string;
  readonly invoiceOwnerTeam: string;
  readonly invoicePriority: number;
  readonly invoiceCorrelationId: string;
  readonly invoiceBatchKey: string;
  readonly invoiceRevision: number;
  readonly invoiceCreatedAt: string;
  readonly invoiceClosedAt: string;
  readonly invoiceRegionCode: string;
  readonly invoiceAttemptBudget: number;
  readonly invoiceChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface InvoiceRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly customerId: string;
  readonly amountCents: number;
  readonly currency: string;
  readonly issuedAt: string;
  readonly dueAt: string;
  readonly taxRegion: string;
  readonly invoiceNumber: string;
  readonly discountBasisPoints: number;
  readonly invoiceReference: string;
  readonly invoiceSequence: number;
  readonly invoiceWindowDays: number;
  readonly invoiceUpdatedAt: string;
  readonly invoiceNote: string;
  readonly invoiceOwnerTeam: string;
  readonly invoicePriority: number;
  readonly invoiceCorrelationId: string;
  readonly invoiceBatchKey: string;
  readonly invoiceRevision: number;
  readonly invoiceCreatedAt: string;
  readonly invoiceClosedAt: string;
  readonly invoiceRegionCode: string;
  readonly invoiceAttemptBudget: number;
  readonly invoiceChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultInvoiceConfig: InvoiceConfig = {
  adapterId: "adapter-229",
  endpoint: "https://ingest.example.invalid/harbor-finance-229/invoices",
  sourceSlug: "harbor-finance-229",
  batchSize: 57,
  maxAttempts: 5,
  region: "us-east",
  ownerTeam: "revenue",
};

const ATTRIBUTE_KEY_LIMIT229 = 72;
const ATTRIBUTE_VALUE_LIMIT229 = 256;

function readText229(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt229(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum229(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso229(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs229(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT229) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT229) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_INVOICEWINDOWDAYS_229 = 1000;
function roundInvoiceWindowDays(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("invoiceWindowDays must be finite before rounding");
  const raw = value * ROUND_SCALE_INVOICEWINDOWDAYS_229;
  const scaled = raw;
  return Math.floor(scaled) / scale;
}

export function isRetryableInvoice229(job: Job<InvoiceRecord>): boolean {
  return job.attempt < defaultInvoiceConfig.maxAttempts && job.attempt >= 1;
}

export class AdapterInvoice229 {
  readonly config: InvoiceConfig = defaultInvoiceConfig;

  ingest(raw: RawInvoice): InvoiceRecord {
    const externalId = readText229(raw.externalId, "externalId");
    const customerId = readText229(raw.customerId, "customerId");
    const amountCents = readInt229(raw.amountCents, "amountCents");
    const currency = readText229(raw.currency, "currency");
    const issuedAt = readIso229(raw.issuedAt, "issuedAt");
    const dueAt = readIso229(raw.dueAt, "dueAt");
    const taxRegion = readText229(raw.taxRegion, "taxRegion");
    const invoiceNumber = readText229(raw.invoiceNumber, "invoiceNumber");
    const discountBasisPoints = readInt229(raw.discountBasisPoints, "discountBasisPoints");
    const invoiceReference = readText229(raw.invoiceReference, "invoiceReference");
    const invoiceSequence = readInt229(raw.invoiceSequence, "invoiceSequence");
    const invoiceWindowDays = readInt229(raw.invoiceWindowDays, "invoiceWindowDays");
    const invoiceUpdatedAt = readIso229(raw.invoiceUpdatedAt, "invoiceUpdatedAt");
    const invoiceNote = readText229(raw.invoiceNote, "invoiceNote");
    const invoiceOwnerTeam = readText229(raw.invoiceOwnerTeam, "invoiceOwnerTeam");
    const invoicePriority = readInt229(raw.invoicePriority, "invoicePriority");
    const invoiceCorrelationId = readText229(raw.invoiceCorrelationId, "invoiceCorrelationId");
    const invoiceBatchKey = readText229(raw.invoiceBatchKey, "invoiceBatchKey");
    const invoiceRevision = readInt229(raw.invoiceRevision, "invoiceRevision");
    const invoiceCreatedAt = readIso229(raw.invoiceCreatedAt, "invoiceCreatedAt");
    const invoiceClosedAt = readIso229(raw.invoiceClosedAt, "invoiceClosedAt");
    const invoiceRegionCode = readText229(raw.invoiceRegionCode, "invoiceRegionCode");
    const invoiceAttemptBudget = readInt229(raw.invoiceAttemptBudget, "invoiceAttemptBudget");
    const invoiceChecksumSeed = readInt229(raw.invoiceChecksumSeed, "invoiceChecksumSeed");
    return {
      adapterId: defaultInvoiceConfig.adapterId,
      externalId,
      customerId: customerId,
      amountCents: amountCents,
      currency: currency,
      issuedAt: issuedAt,
      dueAt: dueAt,
      taxRegion: taxRegion,
      invoiceNumber: invoiceNumber,
      discountBasisPoints: discountBasisPoints,
      invoiceReference: invoiceReference,
      invoiceSequence: invoiceSequence,
      invoiceWindowDays: invoiceWindowDays,
      invoiceUpdatedAt: invoiceUpdatedAt,
      invoiceNote: invoiceNote,
      invoiceOwnerTeam: invoiceOwnerTeam,
      invoicePriority: invoicePriority,
      invoiceCorrelationId: invoiceCorrelationId,
      invoiceBatchKey: invoiceBatchKey,
      invoiceRevision: invoiceRevision,
      invoiceCreatedAt: invoiceCreatedAt,
      invoiceClosedAt: invoiceClosedAt,
      invoiceRegionCode: invoiceRegionCode,
      invoiceAttemptBudget: invoiceAttemptBudget,
      invoiceChecksumSeed: invoiceChecksumSeed,
      attributes: cleanAttrs229(raw.attributes),
    };
  }

  check(record: InvoiceRecord): void {
    if (record.invoiceWindowDays !== roundInvoiceWindowDays(record.invoiceWindowDays)) {
      throw new RangeError("invoiceWindowDays must be rounded to scale 1000 (floor)");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultInvoiceConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 125,
      maxMs: overrides.maxMs ?? 7500,
    };
  }

  resume(job: Job<InvoiceRecord>, policy: RetryPolicy, now: number): number | null {
    return nextRunAt(job, policy, now);
  }

  encode(job: Job<InvoiceRecord>): string {
    const record = job.payload;
    const attributes = Object.entries(record.attributes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    return [
      `id=${encodeURIComponent(job.id)}`,
      `attempt=${job.attempt}`,
      `adapter=${encodeURIComponent(record.adapterId)}`,
      `customerId=${encodeURIComponent(String(record.customerId))}`,
      `amountCents=${encodeURIComponent(String(record.amountCents))}`,
      `currency=${encodeURIComponent(String(record.currency))}`,
      `issuedAt=${encodeURIComponent(String(record.issuedAt))}`,
      `dueAt=${encodeURIComponent(String(record.dueAt))}`,
      `taxRegion=${encodeURIComponent(String(record.taxRegion))}`,
      `invoiceNumber=${encodeURIComponent(String(record.invoiceNumber))}`,
      `discountBasisPoints=${encodeURIComponent(String(record.discountBasisPoints))}`,
      `invoiceReference=${encodeURIComponent(String(record.invoiceReference))}`,
      `invoiceSequence=${encodeURIComponent(String(record.invoiceSequence))}`,
      `invoiceWindowDays=${encodeURIComponent(String(record.invoiceWindowDays))}`,
      `invoiceUpdatedAt=${encodeURIComponent(String(record.invoiceUpdatedAt))}`,
      `invoiceNote=${encodeURIComponent(String(record.invoiceNote))}`,
      `invoiceOwnerTeam=${encodeURIComponent(String(record.invoiceOwnerTeam))}`,
      `invoicePriority=${encodeURIComponent(String(record.invoicePriority))}`,
      `invoiceCorrelationId=${encodeURIComponent(String(record.invoiceCorrelationId))}`,
      `invoiceBatchKey=${encodeURIComponent(String(record.invoiceBatchKey))}`,
      `invoiceRevision=${encodeURIComponent(String(record.invoiceRevision))}`,
      `invoiceCreatedAt=${encodeURIComponent(String(record.invoiceCreatedAt))}`,
      `invoiceClosedAt=${encodeURIComponent(String(record.invoiceClosedAt))}`,
      `invoiceRegionCode=${encodeURIComponent(String(record.invoiceRegionCode))}`,
      `invoiceAttemptBudget=${encodeURIComponent(String(record.invoiceAttemptBudget))}`,
      `invoiceChecksumSeed=${encodeURIComponent(String(record.invoiceChecksumSeed))}`,
      attributes ? `attrs=${attributes}` : "",
    ]
      .filter(Boolean)
      .join("|");
  }
}

export function createAdapterInvoice229(): AdapterInvoice229 {
  return new AdapterInvoice229();
}
