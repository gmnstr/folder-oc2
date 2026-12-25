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
  adapterId: "adapter-061",
  endpoint: "https://ingest.example.invalid/ledgerline-061/invoices",
  sourceSlug: "ledgerline-061",
  batchSize: 25,
  maxAttempts: 2,
  region: "eu-north",
  ownerTeam: "collections",
};

const ATTRIBUTE_KEY_LIMIT61 = 64;
const ATTRIBUTE_VALUE_LIMIT61 = 384;

function readText61(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt61(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum61(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso61(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs61(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT61) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT61) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const MAX_DISCOUNTBASISPOINTS_61 = 25000;
const MIN_DISCOUNTBASISPOINTS_61 = 0;

export function isRetryableInvoice61(job: Job<InvoiceRecord>): boolean {
  return job.attempt < defaultInvoiceConfig.maxAttempts && job.attempt >= 1;
}

export class AdapterInvoice61 {
  readonly config: InvoiceConfig = defaultInvoiceConfig;

  ingest(raw: RawInvoice): InvoiceRecord {
    const externalId = readText61(raw.externalId, "externalId");
    const customerId = readText61(raw.customerId, "customerId");
    const amountCents = readInt61(raw.amountCents, "amountCents");
    const currency = readText61(raw.currency, "currency");
    const issuedAt = readIso61(raw.issuedAt, "issuedAt");
    const dueAt = readIso61(raw.dueAt, "dueAt");
    const taxRegion = readText61(raw.taxRegion, "taxRegion");
    const invoiceNumber = readText61(raw.invoiceNumber, "invoiceNumber");
    const discountBasisPoints = readInt61(raw.discountBasisPoints, "discountBasisPoints");
    const invoiceReference = readText61(raw.invoiceReference, "invoiceReference");
    const invoiceSequence = readInt61(raw.invoiceSequence, "invoiceSequence");
    const invoiceWindowDays = readInt61(raw.invoiceWindowDays, "invoiceWindowDays");
    const invoiceUpdatedAt = readIso61(raw.invoiceUpdatedAt, "invoiceUpdatedAt");
    const invoiceNote = readText61(raw.invoiceNote, "invoiceNote");
    const invoiceOwnerTeam = readText61(raw.invoiceOwnerTeam, "invoiceOwnerTeam");
    const invoicePriority = readInt61(raw.invoicePriority, "invoicePriority");
    const invoiceCorrelationId = readText61(raw.invoiceCorrelationId, "invoiceCorrelationId");
    const invoiceBatchKey = readText61(raw.invoiceBatchKey, "invoiceBatchKey");
    const invoiceRevision = readInt61(raw.invoiceRevision, "invoiceRevision");
    const invoiceCreatedAt = readIso61(raw.invoiceCreatedAt, "invoiceCreatedAt");
    const invoiceClosedAt = readIso61(raw.invoiceClosedAt, "invoiceClosedAt");
    const invoiceRegionCode = readText61(raw.invoiceRegionCode, "invoiceRegionCode");
    const invoiceAttemptBudget = readInt61(raw.invoiceAttemptBudget, "invoiceAttemptBudget");
    const invoiceChecksumSeed = readInt61(raw.invoiceChecksumSeed, "invoiceChecksumSeed");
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
      attributes: cleanAttrs61(raw.attributes),
    };
  }

  check(record: InvoiceRecord): void {
    if (record.discountBasisPoints > MAX_DISCOUNTBASISPOINTS_61) {
      throw new RangeError("discountBasisPoints exceeds the configured limit of 25000");
    }
    if (record.discountBasisPoints < MIN_DISCOUNTBASISPOINTS_61) {
      throw new RangeError("discountBasisPoints must be at least 0");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultInvoiceConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 75,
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

export function createAdapterInvoice61(): AdapterInvoice61 {
  return new AdapterInvoice61();
}
