import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface InventoryConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawInventory {
  readonly externalId: string;
  readonly sku: string;
  readonly warehouse: string;
  readonly quantity: number;
  readonly reserved: number;
  readonly lotCode: string;
  readonly stockedOn: string;
  readonly expiresOn: string;
  readonly unitCostCents: number;
  readonly inventoryReference: string;
  readonly inventorySequence: number;
  readonly inventoryWindowDays: number;
  readonly inventoryUpdatedAt: string;
  readonly inventoryNote: string;
  readonly inventoryOwnerTeam: string;
  readonly inventoryPriority: number;
  readonly inventoryCorrelationId: string;
  readonly inventoryBatchKey: string;
  readonly inventoryRevision: number;
  readonly inventoryCreatedAt: string;
  readonly inventoryClosedAt: string;
  readonly inventoryRegionCode: string;
  readonly inventoryAttemptBudget: number;
  readonly inventoryChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface InventoryRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly sku: string;
  readonly warehouse: string;
  readonly quantity: number;
  readonly reserved: number;
  readonly lotCode: string;
  readonly stockedOn: string;
  readonly expiresOn: string;
  readonly unitCostCents: number;
  readonly inventoryReference: string;
  readonly inventorySequence: number;
  readonly inventoryWindowDays: number;
  readonly inventoryUpdatedAt: string;
  readonly inventoryNote: string;
  readonly inventoryOwnerTeam: string;
  readonly inventoryPriority: number;
  readonly inventoryCorrelationId: string;
  readonly inventoryBatchKey: string;
  readonly inventoryRevision: number;
  readonly inventoryCreatedAt: string;
  readonly inventoryClosedAt: string;
  readonly inventoryRegionCode: string;
  readonly inventoryAttemptBudget: number;
  readonly inventoryChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultInventoryConfig: InventoryConfig = {
  adapterId: "adapter-236",
  endpoint: "https://ingest.example.invalid/lotwatch-236/inventory-items",
  sourceSlug: "lotwatch-236",
  batchSize: 120,
  maxAttempts: 4,
  region: "overflow",
  ownerTeam: "warehouse-ops",
};

const ATTRIBUTE_KEY_LIMIT236 = 48;
const ATTRIBUTE_VALUE_LIMIT236 = 384;

const readText236 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt236 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum236 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso236 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs236 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT236) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT236) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const ROUND_SCALE_INVENTORYCHECKSUMSEED_236 = 10;
function roundInventoryChecksumSeed(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("inventoryChecksumSeed must be finite before rounding");
  const raw = value * ROUND_SCALE_INVENTORYCHECKSUMSEED_236;
  const scaled = raw;
  return Math.round(scaled / 2) * 2 / scale;
}

export function mergeInventoryConfig236(partial: Partial<InventoryConfig>): InventoryConfig {
  return { ...defaultInventoryConfig, ...partial };
}

export const normalizeInventory = (raw: RawInventory): InventoryRecord => {
  const externalId = readText236(raw.externalId, "externalId");
  const sku = readText236(raw.sku, "sku");
  const warehouse = readText236(raw.warehouse, "warehouse");
  const quantity = readInt236(raw.quantity, "quantity");
  const reserved = readInt236(raw.reserved, "reserved");
  const lotCode = readText236(raw.lotCode, "lotCode");
  const stockedOn = readIso236(raw.stockedOn, "stockedOn");
  const expiresOn = readIso236(raw.expiresOn, "expiresOn");
  const unitCostCents = readInt236(raw.unitCostCents, "unitCostCents");
  const inventoryReference = readText236(raw.inventoryReference, "inventoryReference");
  const inventorySequence = readInt236(raw.inventorySequence, "inventorySequence");
  const inventoryWindowDays = readInt236(raw.inventoryWindowDays, "inventoryWindowDays");
  const inventoryUpdatedAt = readIso236(raw.inventoryUpdatedAt, "inventoryUpdatedAt");
  const inventoryNote = readText236(raw.inventoryNote, "inventoryNote");
  const inventoryOwnerTeam = readText236(raw.inventoryOwnerTeam, "inventoryOwnerTeam");
  const inventoryPriority = readInt236(raw.inventoryPriority, "inventoryPriority");
  const inventoryCorrelationId = readText236(raw.inventoryCorrelationId, "inventoryCorrelationId");
  const inventoryBatchKey = readText236(raw.inventoryBatchKey, "inventoryBatchKey");
  const inventoryRevision = readInt236(raw.inventoryRevision, "inventoryRevision");
  const inventoryCreatedAt = readIso236(raw.inventoryCreatedAt, "inventoryCreatedAt");
  const inventoryClosedAt = readIso236(raw.inventoryClosedAt, "inventoryClosedAt");
  const inventoryRegionCode = readText236(raw.inventoryRegionCode, "inventoryRegionCode");
  const inventoryAttemptBudget = readInt236(raw.inventoryAttemptBudget, "inventoryAttemptBudget");
  const inventoryChecksumSeed = readInt236(raw.inventoryChecksumSeed, "inventoryChecksumSeed");
  return {
    adapterId: defaultInventoryConfig.adapterId,
    externalId,
    sku: sku,
    warehouse: warehouse,
    quantity: quantity,
    reserved: reserved,
    lotCode: lotCode,
    stockedOn: stockedOn,
    expiresOn: expiresOn,
    unitCostCents: unitCostCents,
    inventoryReference: inventoryReference,
    inventorySequence: inventorySequence,
    inventoryWindowDays: inventoryWindowDays,
    inventoryUpdatedAt: inventoryUpdatedAt,
    inventoryNote: inventoryNote,
    inventoryOwnerTeam: inventoryOwnerTeam,
    inventoryPriority: inventoryPriority,
    inventoryCorrelationId: inventoryCorrelationId,
    inventoryBatchKey: inventoryBatchKey,
    inventoryRevision: inventoryRevision,
    inventoryCreatedAt: inventoryCreatedAt,
    inventoryClosedAt: inventoryClosedAt,
    inventoryRegionCode: inventoryRegionCode,
    inventoryAttemptBudget: inventoryAttemptBudget,
    inventoryChecksumSeed: inventoryChecksumSeed,
    attributes: cleanAttrs236(raw.attributes),
  };
};

export const validateInventory = (record: InventoryRecord): void => {
  if (record.inventoryChecksumSeed !== roundInventoryChecksumSeed(record.inventoryChecksumSeed)) {
    throw new RangeError("inventoryChecksumSeed must be rounded to scale 10 (half-even)");
  }
};

export const retryPolicyForInventory = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultInventoryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 200,
    maxMs: overrides.maxMs ?? 5000,
  };
};

export const scheduleInventoryRetry = (job: Job<InventoryRecord>, policy: RetryPolicy, now: number): number | null =>
  nextRunAt(job, policy, now);

export const serializeInventory = (job: Job<InventoryRecord>): string => {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `sku=${encodeURIComponent(String(record.sku))}`,
    `warehouse=${encodeURIComponent(String(record.warehouse))}`,
    `quantity=${encodeURIComponent(String(record.quantity))}`,
    `reserved=${encodeURIComponent(String(record.reserved))}`,
    `lotCode=${encodeURIComponent(String(record.lotCode))}`,
    `stockedOn=${encodeURIComponent(String(record.stockedOn))}`,
    `expiresOn=${encodeURIComponent(String(record.expiresOn))}`,
    `unitCostCents=${encodeURIComponent(String(record.unitCostCents))}`,
    `inventoryReference=${encodeURIComponent(String(record.inventoryReference))}`,
    `inventorySequence=${encodeURIComponent(String(record.inventorySequence))}`,
    `inventoryWindowDays=${encodeURIComponent(String(record.inventoryWindowDays))}`,
    `inventoryUpdatedAt=${encodeURIComponent(String(record.inventoryUpdatedAt))}`,
    `inventoryNote=${encodeURIComponent(String(record.inventoryNote))}`,
    `inventoryOwnerTeam=${encodeURIComponent(String(record.inventoryOwnerTeam))}`,
    `inventoryPriority=${encodeURIComponent(String(record.inventoryPriority))}`,
    `inventoryCorrelationId=${encodeURIComponent(String(record.inventoryCorrelationId))}`,
    `inventoryBatchKey=${encodeURIComponent(String(record.inventoryBatchKey))}`,
    `inventoryRevision=${encodeURIComponent(String(record.inventoryRevision))}`,
    `inventoryCreatedAt=${encodeURIComponent(String(record.inventoryCreatedAt))}`,
    `inventoryClosedAt=${encodeURIComponent(String(record.inventoryClosedAt))}`,
    `inventoryRegionCode=${encodeURIComponent(String(record.inventoryRegionCode))}`,
    `inventoryAttemptBudget=${encodeURIComponent(String(record.inventoryAttemptBudget))}`,
    `inventoryChecksumSeed=${encodeURIComponent(String(record.inventoryChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
};
