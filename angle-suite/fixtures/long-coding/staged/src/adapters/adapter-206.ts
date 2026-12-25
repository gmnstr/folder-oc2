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
  adapterId: "adapter-206",
  endpoint: "https://ingest.example.invalid/pacific-route-206/shipments",
  sourceSlug: "pacific-route-206",
  batchSize: 40,
  maxAttempts: 4,
  region: "rotterdam-hub",
  ownerTeam: "last-mile",
};

const ATTRIBUTE_KEY_LIMIT206 = 64;
const ATTRIBUTE_VALUE_LIMIT206 = 512;

const readText206 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt206 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum206 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso206 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs206 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT206) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT206) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

function checksum206(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("shipmentReference contains an unsupported character");
    total += code * ((pos % 3) + 1);
  }
  return total % 103;
}

function validateShipmentReferenceChecksum(value: string): void {
  if (!new RegExp("^[A-Z]{2,6}[0-9]{3,8}-[0-9]{2}$").test(value)) {
    throw new RangeError("shipmentReference is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum206(payload!) !== Number(digits)) {
    throw new RangeError("shipmentReference checksum check failed (expected modulus 103)");
  }
}

export function isRetryableShipment206(job: Job<ShipmentRecord>): boolean {
  return job.attempt < retryPolicyForShipment().maxAttempts && job.attempt >= 1;
}

export const normalizeShipment = (raw: RawShipment): ShipmentRecord => {
  const externalId = readText206(raw.externalId, "externalId");
  const trackingCode = readText206(raw.trackingCode, "trackingCode");
  const weightGrams = readInt206(raw.weightGrams, "weightGrams");
  const volumeCm3 = readInt206(raw.volumeCm3, "volumeCm3");
  const carrier = readText206(raw.carrier, "carrier");
  const destinationCountry = readText206(raw.destinationCountry, "destinationCountry");
  const shippedAt = readIso206(raw.shippedAt, "shippedAt");
  const deliveredBy = readIso206(raw.deliveredBy, "deliveredBy");
  const declaredValueCents = readInt206(raw.declaredValueCents, "declaredValueCents");
  const shipmentReference = readText206(raw.shipmentReference, "shipmentReference");
  const shipmentSequence = readInt206(raw.shipmentSequence, "shipmentSequence");
  const shipmentWindowDays = readInt206(raw.shipmentWindowDays, "shipmentWindowDays");
  const shipmentUpdatedAt = readIso206(raw.shipmentUpdatedAt, "shipmentUpdatedAt");
  const shipmentNote = readText206(raw.shipmentNote, "shipmentNote");
  const shipmentOwnerTeam = readText206(raw.shipmentOwnerTeam, "shipmentOwnerTeam");
  const shipmentPriority = readInt206(raw.shipmentPriority, "shipmentPriority");
  const shipmentCorrelationId = readText206(raw.shipmentCorrelationId, "shipmentCorrelationId");
  const shipmentBatchKey = readText206(raw.shipmentBatchKey, "shipmentBatchKey");
  const shipmentRevision = readInt206(raw.shipmentRevision, "shipmentRevision");
  const shipmentCreatedAt = readIso206(raw.shipmentCreatedAt, "shipmentCreatedAt");
  const shipmentClosedAt = readIso206(raw.shipmentClosedAt, "shipmentClosedAt");
  const shipmentRegionCode = readText206(raw.shipmentRegionCode, "shipmentRegionCode");
  const shipmentAttemptBudget = readInt206(raw.shipmentAttemptBudget, "shipmentAttemptBudget");
  const shipmentChecksumSeed = readInt206(raw.shipmentChecksumSeed, "shipmentChecksumSeed");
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
    attributes: cleanAttrs206(raw.attributes),
  };
};

export const validateShipment = (record: ShipmentRecord): void => {
  validateShipmentReferenceChecksum(record.shipmentReference);
  if (record.shipmentReference.length < 5) throw new RangeError("shipmentReference is too short for checksum verification");
};

export const retryPolicyForShipment = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultShipmentConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 1800,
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
