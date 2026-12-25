import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface ShipmentConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawShipment {
  readonly externalId: string;
  readonly trackingCode: string;
  readonly weightGrams: number;
  readonly volumeCm3: number;
  readonly carrier: string;
  readonly destinationCountry: string;
  readonly shippedAt: string;
  readonly deliveredBy: string;
  readonly declaredValueCents: number;
  readonly shipmentReference: string;
  readonly shipmentSequence: number;
  readonly shipmentWindowDays: number;
  readonly shipmentUpdatedAt: string;
  readonly shipmentNote: string;
  readonly shipmentOwnerTeam: string;
  readonly shipmentPriority: number;
  readonly shipmentCorrelationId: string;
  readonly shipmentBatchKey: string;
  readonly shipmentRevision: number;
  readonly shipmentCreatedAt: string;
  readonly shipmentClosedAt: string;
  readonly shipmentRegionCode: string;
  readonly shipmentAttemptBudget: number;
  readonly shipmentChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface ShipmentRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly trackingCode: string;
  readonly weightGrams: number;
  readonly volumeCm3: number;
  readonly carrier: string;
  readonly destinationCountry: string;
  readonly shippedAt: string;
  readonly deliveredBy: string;
  readonly declaredValueCents: number;
  readonly shipmentReference: string;
  readonly shipmentSequence: number;
  readonly shipmentWindowDays: number;
  readonly shipmentUpdatedAt: string;
  readonly shipmentNote: string;
  readonly shipmentOwnerTeam: string;
  readonly shipmentPriority: number;
  readonly shipmentCorrelationId: string;
  readonly shipmentBatchKey: string;
  readonly shipmentRevision: number;
  readonly shipmentCreatedAt: string;
  readonly shipmentClosedAt: string;
  readonly shipmentRegionCode: string;
  readonly shipmentAttemptBudget: number;
  readonly shipmentChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultShipmentConfig: ShipmentConfig = {
  adapterId: "adapter-182",
  endpoint: "https://ingest.example.invalid/northwind-freight-182/shipments",
  sourceSlug: "northwind-freight-182",
  batchSize: 200,
  maxAttempts: 5,
  region: "lyon-hub",
  ownerTeam: "linehaul",
};

const ATTRIBUTE_KEY_LIMIT182 = 64;
const ATTRIBUTE_VALUE_LIMIT182 = 512;

const readText182 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt182 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum182 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso182 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs182 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT182) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT182) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const SHIPMENTCLOSEDAT_WINDOW_DAYS_182 = 7;
const SHIPMENTCLOSEDAT_WINDOW_MS_182 = 7 * 86_400_000;

export function describeShipment182(): Record<string, string | number> {
  return {
    adapterId: defaultShipmentConfig.adapterId,
    endpoint: defaultShipmentConfig.endpoint,
    sourceSlug: defaultShipmentConfig.sourceSlug,
    batchSize: defaultShipmentConfig.batchSize,
    maxAttempts: defaultShipmentConfig.maxAttempts,
    region: defaultShipmentConfig.region,
  };
}

export const normalizeShipment = (raw: RawShipment): ShipmentRecord => {
  const externalId = readText182(raw.externalId, "externalId");
  const trackingCode = readText182(raw.trackingCode, "trackingCode");
  const weightGrams = readInt182(raw.weightGrams, "weightGrams");
  const volumeCm3 = readInt182(raw.volumeCm3, "volumeCm3");
  const carrier = readText182(raw.carrier, "carrier");
  const destinationCountry = readText182(raw.destinationCountry, "destinationCountry");
  const shippedAt = readIso182(raw.shippedAt, "shippedAt");
  const deliveredBy = readIso182(raw.deliveredBy, "deliveredBy");
  const declaredValueCents = readInt182(raw.declaredValueCents, "declaredValueCents");
  const shipmentReference = readText182(raw.shipmentReference, "shipmentReference");
  const shipmentSequence = readInt182(raw.shipmentSequence, "shipmentSequence");
  const shipmentWindowDays = readInt182(raw.shipmentWindowDays, "shipmentWindowDays");
  const shipmentUpdatedAt = readIso182(raw.shipmentUpdatedAt, "shipmentUpdatedAt");
  const shipmentNote = readText182(raw.shipmentNote, "shipmentNote");
  const shipmentOwnerTeam = readText182(raw.shipmentOwnerTeam, "shipmentOwnerTeam");
  const shipmentPriority = readInt182(raw.shipmentPriority, "shipmentPriority");
  const shipmentCorrelationId = readText182(raw.shipmentCorrelationId, "shipmentCorrelationId");
  const shipmentBatchKey = readText182(raw.shipmentBatchKey, "shipmentBatchKey");
  const shipmentRevision = readInt182(raw.shipmentRevision, "shipmentRevision");
  const shipmentCreatedAt = readIso182(raw.shipmentCreatedAt, "shipmentCreatedAt");
  const shipmentClosedAt = readIso182(raw.shipmentClosedAt, "shipmentClosedAt");
  const shipmentRegionCode = readText182(raw.shipmentRegionCode, "shipmentRegionCode");
  const shipmentAttemptBudget = readInt182(raw.shipmentAttemptBudget, "shipmentAttemptBudget");
  const shipmentChecksumSeed = readInt182(raw.shipmentChecksumSeed, "shipmentChecksumSeed");
  return {
    adapterId: defaultShipmentConfig.adapterId,
    externalId,
    trackingCode: trackingCode,
    weightGrams: weightGrams,
    volumeCm3: volumeCm3,
    carrier: carrier,
    destinationCountry: destinationCountry,
    shippedAt: shippedAt,
    deliveredBy: deliveredBy,
    declaredValueCents: declaredValueCents,
    shipmentReference: shipmentReference,
    shipmentSequence: shipmentSequence,
    shipmentWindowDays: shipmentWindowDays,
    shipmentUpdatedAt: shipmentUpdatedAt,
    shipmentNote: shipmentNote,
    shipmentOwnerTeam: shipmentOwnerTeam,
    shipmentPriority: shipmentPriority,
    shipmentCorrelationId: shipmentCorrelationId,
    shipmentBatchKey: shipmentBatchKey,
    shipmentRevision: shipmentRevision,
    shipmentCreatedAt: shipmentCreatedAt,
    shipmentClosedAt: shipmentClosedAt,
    shipmentRegionCode: shipmentRegionCode,
    shipmentAttemptBudget: shipmentAttemptBudget,
    shipmentChecksumSeed: shipmentChecksumSeed,
    attributes: cleanAttrs182(raw.attributes),
  };
};

export const validateShipment = (record: ShipmentRecord): void => {
  const early = Date.parse(record.shippedAt);
  const late = Date.parse(record.shipmentClosedAt);
  if (late < early) {
    throw new RangeError("shipmentClosedAt cannot precede shippedAt");
  }
  if (late - early > SHIPMENTCLOSEDAT_WINDOW_MS_182) {
    throw new RangeError("shipmentClosedAt falls outside the allowed window of 7 days");
  }
};

export const retryPolicyForShipment = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultShipmentConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 150,
    maxMs: overrides.maxMs ?? 2500,
  };
};

export const scheduleShipmentRetry = (job: Job<ShipmentRecord>, policy: RetryPolicy, now: number): number | null =>
  nextRunAt(job, policy, now);

export const serializeShipment = (job: Job<ShipmentRecord>): string => {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `trackingCode=${encodeURIComponent(String(record.trackingCode))}`,
    `weightGrams=${encodeURIComponent(String(record.weightGrams))}`,
    `volumeCm3=${encodeURIComponent(String(record.volumeCm3))}`,
    `carrier=${encodeURIComponent(String(record.carrier))}`,
    `destinationCountry=${encodeURIComponent(String(record.destinationCountry))}`,
    `shippedAt=${encodeURIComponent(String(record.shippedAt))}`,
    `deliveredBy=${encodeURIComponent(String(record.deliveredBy))}`,
    `declaredValueCents=${encodeURIComponent(String(record.declaredValueCents))}`,
    `shipmentReference=${encodeURIComponent(String(record.shipmentReference))}`,
    `shipmentSequence=${encodeURIComponent(String(record.shipmentSequence))}`,
    `shipmentWindowDays=${encodeURIComponent(String(record.shipmentWindowDays))}`,
    `shipmentUpdatedAt=${encodeURIComponent(String(record.shipmentUpdatedAt))}`,
    `shipmentNote=${encodeURIComponent(String(record.shipmentNote))}`,
    `shipmentOwnerTeam=${encodeURIComponent(String(record.shipmentOwnerTeam))}`,
    `shipmentPriority=${encodeURIComponent(String(record.shipmentPriority))}`,
    `shipmentCorrelationId=${encodeURIComponent(String(record.shipmentCorrelationId))}`,
    `shipmentBatchKey=${encodeURIComponent(String(record.shipmentBatchKey))}`,
    `shipmentRevision=${encodeURIComponent(String(record.shipmentRevision))}`,
    `shipmentCreatedAt=${encodeURIComponent(String(record.shipmentCreatedAt))}`,
    `shipmentClosedAt=${encodeURIComponent(String(record.shipmentClosedAt))}`,
    `shipmentRegionCode=${encodeURIComponent(String(record.shipmentRegionCode))}`,
    `shipmentAttemptBudget=${encodeURIComponent(String(record.shipmentAttemptBudget))}`,
    `shipmentChecksumSeed=${encodeURIComponent(String(record.shipmentChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
};
