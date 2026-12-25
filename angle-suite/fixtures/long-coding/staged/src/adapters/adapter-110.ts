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
  adapterId: "adapter-110",
  endpoint: "https://ingest.example.invalid/parcelmesh-110/shipments",
  sourceSlug: "parcelmesh-110",
  batchSize: 57,
  maxAttempts: 2,
  region: "malmo-hub",
  ownerTeam: "last-mile",
};

const ATTRIBUTE_KEY_LIMIT110 = 64;
const ATTRIBUTE_VALUE_LIMIT110 = 256;

const readText110 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt110 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum110 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso110 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs110 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT110) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT110) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const ROUND_SCALE_SHIPMENTWINDOWDAYS_110 = 100;
function roundShipmentWindowDays(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("shipmentWindowDays must be finite before rounding");
  const raw = value * ROUND_SCALE_SHIPMENTWINDOWDAYS_110;
  const scaled = raw;
  return Math.floor(scaled) / scale;
}

export function withDefaultsShipment110(raw: Partial<RawShipment>): Partial<RawShipment> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export const normalizeShipment = (raw: RawShipment): ShipmentRecord => {
  const externalId = readText110(raw.externalId, "externalId");
  const trackingCode = readText110(raw.trackingCode, "trackingCode");
  const weightGrams = readInt110(raw.weightGrams, "weightGrams");
  const volumeCm3 = readInt110(raw.volumeCm3, "volumeCm3");
  const carrier = readText110(raw.carrier, "carrier");
  const destinationCountry = readText110(raw.destinationCountry, "destinationCountry");
  const shippedAt = readIso110(raw.shippedAt, "shippedAt");
  const deliveredBy = readIso110(raw.deliveredBy, "deliveredBy");
  const declaredValueCents = readInt110(raw.declaredValueCents, "declaredValueCents");
  const shipmentReference = readText110(raw.shipmentReference, "shipmentReference");
  const shipmentSequence = readInt110(raw.shipmentSequence, "shipmentSequence");
  const shipmentWindowDays = readInt110(raw.shipmentWindowDays, "shipmentWindowDays");
  const shipmentUpdatedAt = readIso110(raw.shipmentUpdatedAt, "shipmentUpdatedAt");
  const shipmentNote = readText110(raw.shipmentNote, "shipmentNote");
  const shipmentOwnerTeam = readText110(raw.shipmentOwnerTeam, "shipmentOwnerTeam");
  const shipmentPriority = readInt110(raw.shipmentPriority, "shipmentPriority");
  const shipmentCorrelationId = readText110(raw.shipmentCorrelationId, "shipmentCorrelationId");
  const shipmentBatchKey = readText110(raw.shipmentBatchKey, "shipmentBatchKey");
  const shipmentRevision = readInt110(raw.shipmentRevision, "shipmentRevision");
  const shipmentCreatedAt = readIso110(raw.shipmentCreatedAt, "shipmentCreatedAt");
  const shipmentClosedAt = readIso110(raw.shipmentClosedAt, "shipmentClosedAt");
  const shipmentRegionCode = readText110(raw.shipmentRegionCode, "shipmentRegionCode");
  const shipmentAttemptBudget = readInt110(raw.shipmentAttemptBudget, "shipmentAttemptBudget");
  const shipmentChecksumSeed = readInt110(raw.shipmentChecksumSeed, "shipmentChecksumSeed");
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
    attributes: cleanAttrs110(raw.attributes),
  };
};

export const validateShipment = (record: ShipmentRecord): void => {
  if (record.shipmentWindowDays !== roundShipmentWindowDays(record.shipmentWindowDays)) {
    throw new RangeError("shipmentWindowDays must be rounded to scale 100 (floor)");
  }
};

export const retryPolicyForShipment = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultShipmentConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
    maxMs: overrides.maxMs ?? 5000,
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
