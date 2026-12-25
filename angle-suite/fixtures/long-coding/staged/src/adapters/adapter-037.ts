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
  adapterId: "adapter-037",
  endpoint: "https://ingest.example.invalid/northstar-billing-037/invoices",
  sourceSlug: "northstar-billing-037",
  batchSize: 120,
  maxAttempts: 2,
  region: "ap-south",
  ownerTeam: "revenue",
};

const ATTRIBUTE_KEY_LIMIT37 = 64;
const ATTRIBUTE_VALUE_LIMIT37 = 512;

function readText37(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt37(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum37(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso37(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs37(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT37) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT37) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_INVOICECORRELATIONID_37: ReadonlySet<string> = new Set(["GBP","NOK","DKK","EUR","USD"]);
function isAllowedInvoiceCorrelationId(value: string): boolean {
  return ALLOWED_INVOICECORRELATIONID_37.has(value.toUpperCase());
}

export function isRetryableInvoice37(job: Job<InvoiceRecord>): boolean {
  return job.attempt < defaultInvoiceConfig.maxAttempts && job.attempt >= 1;
}

export class AdapterInvoice37 {
  readonly config: InvoiceConfig = defaultInvoiceConfig;

  ingest(raw: RawInvoice): InvoiceRecord {
    const externalId = readText37(raw.externalId, "externalId");
    const customerId = readText37(raw.customerId, "customerId");
    const amountCents = readInt37(raw.amountCents, "amountCents");
    const currency = readText37(raw.currency, "currency");
    const issuedAt = readIso37(raw.issuedAt, "issuedAt");
    const dueAt = readIso37(raw.dueAt, "dueAt");
    const taxRegion = readText37(raw.taxRegion, "taxRegion");
    const invoiceNumber = readText37(raw.invoiceNumber, "invoiceNumber");
    const discountBasisPoints = readInt37(raw.discountBasisPoints, "discountBasisPoints");
    const invoiceReference = readText37(raw.invoiceReference, "invoiceReference");
    const invoiceSequence = readInt37(raw.invoiceSequence, "invoiceSequence");
    const invoiceWindowDays = readInt37(raw.invoiceWindowDays, "invoiceWindowDays");
    const invoiceUpdatedAt = readIso37(raw.invoiceUpdatedAt, "invoiceUpdatedAt");
    const invoiceNote = readText37(raw.invoiceNote, "invoiceNote");
    const invoiceOwnerTeam = readText37(raw.invoiceOwnerTeam, "invoiceOwnerTeam");
    const invoicePriority = readInt37(raw.invoicePriority, "invoicePriority");
    const invoiceCorrelationId = readText37(raw.invoiceCorrelationId, "invoiceCorrelationId");
    const invoiceBatchKey = readText37(raw.invoiceBatchKey, "invoiceBatchKey");
    const invoiceRevision = readInt37(raw.invoiceRevision, "invoiceRevision");
    const invoiceCreatedAt = readIso37(raw.invoiceCreatedAt, "invoiceCreatedAt");
    const invoiceClosedAt = readIso37(raw.invoiceClosedAt, "invoiceClosedAt");
    const invoiceRegionCode = readText37(raw.invoiceRegionCode, "invoiceRegionCode");
    const invoiceAttemptBudget = readInt37(raw.invoiceAttemptBudget, "invoiceAttemptBudget");
    const invoiceChecksumSeed = readInt37(raw.invoiceChecksumSeed, "invoiceChecksumSeed");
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
      attributes: cleanAttrs37(raw.attributes),
    };
  }

  check(record: InvoiceRecord): void {
    if (!isAllowedInvoiceCorrelationId(record.invoiceCorrelationId)) {
      throw new RangeError("invoiceCorrelationId value is not in the supported allowlist: GBP, NOK, DKK, EUR, USD");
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

export function createAdapterInvoice37(): AdapterInvoice37 {
  return new AdapterInvoice37();
}
