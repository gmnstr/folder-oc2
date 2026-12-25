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
  adapterId: "adapter-068",
  endpoint: "https://ingest.example.invalid/shelfline-068/inventory-items",
  sourceSlug: "shelfline-068",
  batchSize: 57,
  maxAttempts: 5,
  region: "dock-south",
  ownerTeam: "inventory-core",
};

const ATTRIBUTE_KEY_LIMIT68 = 64;
const ATTRIBUTE_VALUE_LIMIT68 = 512;

const readText68 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt68 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum68 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso68 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs68 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT68) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT68) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

const FLOOR_INVENTORYREVISION_68 = 48;
const CEILING_INVENTORYREVISION_68 = 192;

export function mergeInventoryConfig68(partial: Partial<InventoryConfig>): InventoryConfig {
  return { ...defaultInventoryConfig, ...partial };
}

export const normalizeInventory = (raw: RawInventory): InventoryRecord => {
  const externalId = readText68(raw.externalId, "externalId");
  const sku = readText68(raw.sku, "sku");
  const warehouse = readText68(raw.warehouse, "warehouse");
  const quantity = readInt68(raw.quantity, "quantity");
  const reserved = readInt68(raw.reserved, "reserved");
  const lotCode = readText68(raw.lotCode, "lotCode");
  const stockedOn = readIso68(raw.stockedOn, "stockedOn");
  const expiresOn = readIso68(raw.expiresOn, "expiresOn");
  const unitCostCents = readInt68(raw.unitCostCents, "unitCostCents");
  const inventoryReference = readText68(raw.inventoryReference, "inventoryReference");
  const inventorySequence = readInt68(raw.inventorySequence, "inventorySequence");
  const inventoryWindowDays = readInt68(raw.inventoryWindowDays, "inventoryWindowDays");
  const inventoryUpdatedAt = readIso68(raw.inventoryUpdatedAt, "inventoryUpdatedAt");
  const inventoryNote = readText68(raw.inventoryNote, "inventoryNote");
  const inventoryOwnerTeam = readText68(raw.inventoryOwnerTeam, "inventoryOwnerTeam");
  const inventoryPriority = readInt68(raw.inventoryPriority, "inventoryPriority");
  const inventoryCorrelationId = readText68(raw.inventoryCorrelationId, "inventoryCorrelationId");
  const inventoryBatchKey = readText68(raw.inventoryBatchKey, "inventoryBatchKey");
  const inventoryRevision = readInt68(raw.inventoryRevision, "inventoryRevision");
  const inventoryCreatedAt = readIso68(raw.inventoryCreatedAt, "inventoryCreatedAt");
  const inventoryClosedAt = readIso68(raw.inventoryClosedAt, "inventoryClosedAt");
  const inventoryRegionCode = readText68(raw.inventoryRegionCode, "inventoryRegionCode");
  const inventoryAttemptBudget = readInt68(raw.inventoryAttemptBudget, "inventoryAttemptBudget");
  const inventoryChecksumSeed = readInt68(raw.inventoryChecksumSeed, "inventoryChecksumSeed");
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
    attributes: cleanAttrs68(raw.attributes),
  };
};

export const validateInventory = (record: InventoryRecord): void => {
  if (record.inventoryRevision < FLOOR_INVENTORYREVISION_68) {
    throw new RangeError("inventoryRevision is below the configured limit floor of 48");
  }
  if (record.inventoryRevision > CEILING_INVENTORYREVISION_68) {
    throw new RangeError("inventoryRevision exceeds the configured ceiling");
  }
};

export const retryPolicyForInventory = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultInventoryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 150,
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
