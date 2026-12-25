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
  adapterId: "adapter-212",
  endpoint: "https://ingest.example.invalid/lotwatch-212/inventory-items",
  sourceSlug: "lotwatch-212",
  batchSize: 40,
  maxAttempts: 5,
  region: "dock-south",
  ownerTeam: "replenishment",
};

const ATTRIBUTE_KEY_LIMIT212 = 48;
const ATTRIBUTE_VALUE_LIMIT212 = 384;

const readText212 = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
};

const readInt212 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
};

const readNum212 = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
};

const readIso212 = (value: unknown, field: string): string => {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
};

const cleanAttrs212 = (attributes?: Record<string, string>): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT212) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT212) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
};

function checksum212(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("inventoryNote contains an unsupported character");
    total += code * ((pos % 3) + 1);
  }
  return total % 97;
}

function validateInventoryNoteChecksum(value: string): void {
  if (!new RegExp("^[A-Z]{2,6}[0-9]{3,8}-[0-9]{2}$").test(value)) {
    throw new RangeError("inventoryNote is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum212(payload!) !== Number(digits)) {
    throw new RangeError("inventoryNote checksum check failed (expected modulus 97)");
  }
}

export function isRetryableInventory212(job: Job<InventoryRecord>): boolean {
  return job.attempt < retryPolicyForInventory().maxAttempts && job.attempt >= 1;
}

export const normalizeInventory = (raw: RawInventory): InventoryRecord => {
  const externalId = readText212(raw.externalId, "externalId");
  const sku = readText212(raw.sku, "sku");
  const warehouse = readText212(raw.warehouse, "warehouse");
  const quantity = readInt212(raw.quantity, "quantity");
  const reserved = readInt212(raw.reserved, "reserved");
  const lotCode = readText212(raw.lotCode, "lotCode");
  const stockedOn = readIso212(raw.stockedOn, "stockedOn");
  const expiresOn = readIso212(raw.expiresOn, "expiresOn");
  const unitCostCents = readInt212(raw.unitCostCents, "unitCostCents");
  const inventoryReference = readText212(raw.inventoryReference, "inventoryReference");
  const inventorySequence = readInt212(raw.inventorySequence, "inventorySequence");
  const inventoryWindowDays = readInt212(raw.inventoryWindowDays, "inventoryWindowDays");
  const inventoryUpdatedAt = readIso212(raw.inventoryUpdatedAt, "inventoryUpdatedAt");
  const inventoryNote = readText212(raw.inventoryNote, "inventoryNote");
  const inventoryOwnerTeam = readText212(raw.inventoryOwnerTeam, "inventoryOwnerTeam");
  const inventoryPriority = readInt212(raw.inventoryPriority, "inventoryPriority");
  const inventoryCorrelationId = readText212(raw.inventoryCorrelationId, "inventoryCorrelationId");
  const inventoryBatchKey = readText212(raw.inventoryBatchKey, "inventoryBatchKey");
  const inventoryRevision = readInt212(raw.inventoryRevision, "inventoryRevision");
  const inventoryCreatedAt = readIso212(raw.inventoryCreatedAt, "inventoryCreatedAt");
  const inventoryClosedAt = readIso212(raw.inventoryClosedAt, "inventoryClosedAt");
  const inventoryRegionCode = readText212(raw.inventoryRegionCode, "inventoryRegionCode");
  const inventoryAttemptBudget = readInt212(raw.inventoryAttemptBudget, "inventoryAttemptBudget");
  const inventoryChecksumSeed = readInt212(raw.inventoryChecksumSeed, "inventoryChecksumSeed");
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
    attributes: cleanAttrs212(raw.attributes),
  };
};

export const validateInventory = (record: InventoryRecord): void => {
  validateInventoryNoteChecksum(record.inventoryNote);
  if (record.inventoryNote.length < 5) throw new RangeError("inventoryNote is too short for checksum verification");
};

export const retryPolicyForInventory = (overrides: Partial<RetryPolicy> = {}): RetryPolicy => {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultInventoryConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
    maxMs: overrides.maxMs ?? 7500,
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
