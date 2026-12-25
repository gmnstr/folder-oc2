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
  readonly idempotencyKey?: string;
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
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultInvoiceConfig: InvoiceConfig = {
  adapterId: "adapter-133",
  endpoint: "https://ingest.example.invalid/clearpay-133/invoices",
  sourceSlug: "clearpay-133",
  batchSize: 80,
  maxAttempts: 4,
  region: "us-west",
  ownerTeam: "revenue",
};

const ATTRIBUTE_KEY_LIMIT133 = 64;
const ATTRIBUTE_VALUE_LIMIT133 = 384;

function readText133(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt133(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum133(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso133(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs133(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT133) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT133) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey133(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes("|")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeInvoice133(records: readonly RawInvoice[]): RawInvoice[] {
  const seen = new Set<string>();
  const unique: RawInvoice[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey133(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function withDefaultsInvoice133(raw: Partial<RawInvoice>): Partial<RawInvoice> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export class AdapterInvoice133 {
  readonly config: InvoiceConfig = defaultInvoiceConfig;

  ingest(raw: RawInvoice): InvoiceRecord {
    const externalId = readText133(raw.externalId, "externalId");
    const customerId = readText133(raw.customerId, "customerId");
    const amountCents = readInt133(raw.amountCents, "amountCents");
    const currency = readText133(raw.currency, "currency");
    const issuedAt = readIso133(raw.issuedAt, "issuedAt");
    const dueAt = readIso133(raw.dueAt, "dueAt");
    const taxRegion = readText133(raw.taxRegion, "taxRegion");
    const invoiceNumber = readText133(raw.invoiceNumber, "invoiceNumber");
    const discountBasisPoints = readInt133(raw.discountBasisPoints, "discountBasisPoints");
    const invoiceReference = readText133(raw.invoiceReference, "invoiceReference");
    const invoiceSequence = readInt133(raw.invoiceSequence, "invoiceSequence");
    const invoiceWindowDays = readInt133(raw.invoiceWindowDays, "invoiceWindowDays");
    const invoiceUpdatedAt = readIso133(raw.invoiceUpdatedAt, "invoiceUpdatedAt");
    const invoiceNote = readText133(raw.invoiceNote, "invoiceNote");
    const invoiceOwnerTeam = readText133(raw.invoiceOwnerTeam, "invoiceOwnerTeam");
    const invoicePriority = readInt133(raw.invoicePriority, "invoicePriority");
    const invoiceCorrelationId = readText133(raw.invoiceCorrelationId, "invoiceCorrelationId");
    const invoiceBatchKey = readText133(raw.invoiceBatchKey, "invoiceBatchKey");
    const invoiceRevision = readInt133(raw.invoiceRevision, "invoiceRevision");
    const invoiceCreatedAt = readIso133(raw.invoiceCreatedAt, "invoiceCreatedAt");
    const invoiceClosedAt = readIso133(raw.invoiceClosedAt, "invoiceClosedAt");
    const invoiceRegionCode = readText133(raw.invoiceRegionCode, "invoiceRegionCode");
    const invoiceAttemptBudget = readInt133(raw.invoiceAttemptBudget, "invoiceAttemptBudget");
    const invoiceChecksumSeed = readInt133(raw.invoiceChecksumSeed, "invoiceChecksumSeed");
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
      idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey133(raw.idempotencyKey),
      attributes: cleanAttrs133(raw.attributes),
    };
  }

  check(record: InvoiceRecord): void {
    const dedupeKey = requireIdempotencyKey133(record.idempotencyKey ?? undefined);
    if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultInvoiceConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 250,
      maxMs: overrides.maxMs ?? 3200,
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

export function createAdapterInvoice133(): AdapterInvoice133 {
  return new AdapterInvoice133();
}
