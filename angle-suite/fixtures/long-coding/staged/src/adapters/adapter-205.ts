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
  adapterId: "adapter-205",
  endpoint: "https://ingest.example.invalid/harbor-finance-205/invoices",
  sourceSlug: "harbor-finance-205",
  batchSize: 25,
  maxAttempts: 6,
  region: "eu-west",
  ownerTeam: "billing-core",
};

const ATTRIBUTE_KEY_LIMIT205 = 64;
const ATTRIBUTE_VALUE_LIMIT205 = 384;

function readText205(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt205(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum205(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso205(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs205(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT205) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT205) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const FLOOR_INVOICECHECKSUMSEED_205 = 310000;
const CEILING_INVOICECHECKSUMSEED_205 = 1240000;

export function describeInvoice205(): Record<string, string | number> {
  return {
    adapterId: defaultInvoiceConfig.adapterId,
    endpoint: defaultInvoiceConfig.endpoint,
    sourceSlug: defaultInvoiceConfig.sourceSlug,
    batchSize: defaultInvoiceConfig.batchSize,
    maxAttempts: defaultInvoiceConfig.maxAttempts,
    region: defaultInvoiceConfig.region,
  };
}

export class AdapterInvoice205 {
  readonly config: InvoiceConfig = defaultInvoiceConfig;

  ingest(raw: RawInvoice): InvoiceRecord {
    const externalId = readText205(raw.externalId, "externalId");
    const customerId = readText205(raw.customerId, "customerId");
    const amountCents = readInt205(raw.amountCents, "amountCents");
    const currency = readText205(raw.currency, "currency");
    const issuedAt = readIso205(raw.issuedAt, "issuedAt");
    const dueAt = readIso205(raw.dueAt, "dueAt");
    const taxRegion = readText205(raw.taxRegion, "taxRegion");
    const invoiceNumber = readText205(raw.invoiceNumber, "invoiceNumber");
    const discountBasisPoints = readInt205(raw.discountBasisPoints, "discountBasisPoints");
    const invoiceReference = readText205(raw.invoiceReference, "invoiceReference");
    const invoiceSequence = readInt205(raw.invoiceSequence, "invoiceSequence");
    const invoiceWindowDays = readInt205(raw.invoiceWindowDays, "invoiceWindowDays");
    const invoiceUpdatedAt = readIso205(raw.invoiceUpdatedAt, "invoiceUpdatedAt");
    const invoiceNote = readText205(raw.invoiceNote, "invoiceNote");
    const invoiceOwnerTeam = readText205(raw.invoiceOwnerTeam, "invoiceOwnerTeam");
    const invoicePriority = readInt205(raw.invoicePriority, "invoicePriority");
    const invoiceCorrelationId = readText205(raw.invoiceCorrelationId, "invoiceCorrelationId");
    const invoiceBatchKey = readText205(raw.invoiceBatchKey, "invoiceBatchKey");
    const invoiceRevision = readInt205(raw.invoiceRevision, "invoiceRevision");
    const invoiceCreatedAt = readIso205(raw.invoiceCreatedAt, "invoiceCreatedAt");
    const invoiceClosedAt = readIso205(raw.invoiceClosedAt, "invoiceClosedAt");
    const invoiceRegionCode = readText205(raw.invoiceRegionCode, "invoiceRegionCode");
    const invoiceAttemptBudget = readInt205(raw.invoiceAttemptBudget, "invoiceAttemptBudget");
    const invoiceChecksumSeed = readInt205(raw.invoiceChecksumSeed, "invoiceChecksumSeed");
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
      attributes: cleanAttrs205(raw.attributes),
    };
  }

  check(record: InvoiceRecord): void {
    if (record.invoiceChecksumSeed < FLOOR_INVOICECHECKSUMSEED_205) {
      throw new RangeError("invoiceChecksumSeed is below the configured limit floor of 310000");
    }
    if (record.invoiceChecksumSeed > CEILING_INVOICECHECKSUMSEED_205) {
      throw new RangeError("invoiceChecksumSeed exceeds the configured ceiling");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultInvoiceConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 150,
      maxMs: overrides.maxMs ?? 1800,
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

export function createAdapterInvoice205(): AdapterInvoice205 {
  return new AdapterInvoice205();
}
