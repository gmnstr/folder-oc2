import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface TicketConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawTicket {
  readonly externalId: string;
  readonly ticketRef: string;
  readonly priority: string;
  readonly queueName: string;
  readonly openedAt: string;
  readonly dueAt: string;
  readonly assignee: string;
  readonly channel: string;
  readonly reopenCount: number;
  readonly ticketReference: string;
  readonly ticketSequence: number;
  readonly ticketWindowDays: number;
  readonly ticketUpdatedAt: string;
  readonly ticketNote: string;
  readonly ticketOwnerTeam: string;
  readonly ticketPriority: number;
  readonly ticketCorrelationId: string;
  readonly ticketBatchKey: string;
  readonly ticketRevision: number;
  readonly ticketCreatedAt: string;
  readonly ticketClosedAt: string;
  readonly ticketRegionCode: string;
  readonly ticketAttemptBudget: number;
  readonly ticketChecksumSeed: number;
  readonly idempotencyKey?: string;
  readonly attributes?: Record<string, string>;
}

export interface TicketRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly ticketRef: string;
  readonly priority: string;
  readonly queueName: string;
  readonly openedAt: string;
  readonly dueAt: string;
  readonly assignee: string;
  readonly channel: string;
  readonly reopenCount: number;
  readonly ticketReference: string;
  readonly ticketSequence: number;
  readonly ticketWindowDays: number;
  readonly ticketUpdatedAt: string;
  readonly ticketNote: string;
  readonly ticketOwnerTeam: string;
  readonly ticketPriority: number;
  readonly ticketCorrelationId: string;
  readonly ticketBatchKey: string;
  readonly ticketRevision: number;
  readonly ticketCreatedAt: string;
  readonly ticketClosedAt: string;
  readonly ticketRegionCode: string;
  readonly ticketAttemptBudget: number;
  readonly ticketChecksumSeed: number;
  readonly idempotencyKey: string | null;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultTicketConfig: TicketConfig = {
  adapterId: "adapter-150",
  endpoint: "https://ingest.example.invalid/deskline-150/tickets",
  sourceSlug: "deskline-150",
  batchSize: 200,
  maxAttempts: 4,
  region: "emea-queue",
  ownerTeam: "tier1",
};

const ATTRIBUTE_KEY_LIMIT150 = 48;
const ATTRIBUTE_VALUE_LIMIT150 = 512;

function readText150(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt150(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum150(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso150(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs150(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT150) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT150) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function requireIdempotencyKey150(value: string | undefined): string {
  if (typeof value !== "string") throw new RangeError("missing idempotency key");
  const trimmed = value.trim();
  if (trimmed.length < 8 || trimmed.length > 64 || !trimmed.includes("|")) {
    throw new RangeError("malformed idempotency key for deduplication");
  }
  return trimmed;
}

export function dedupeTicket150(records: readonly RawTicket[]): RawTicket[] {
  const seen = new Set<string>();
  const unique: RawTicket[] = [];
  for (const record of records) {
    const key = requireIdempotencyKey150(record.idempotencyKey);
    if (seen.has(key)) throw new RangeError("duplicate idempotency key rejected");
    seen.add(key);
    unique.push(record);
  }
  return unique;
}

export function isRetryableTicket150(job: Job<TicketRecord>): boolean {
  return job.attempt < retryPolicyForTicket().maxAttempts && job.attempt >= 1;
}

export function normalizeTicket(raw: RawTicket): TicketRecord {
  const externalId = readText150(raw.externalId, "externalId");
  const ticketRef = readText150(raw.ticketRef, "ticketRef");
  const priority = readText150(raw.priority, "priority");
  const queueName = readText150(raw.queueName, "queueName");
  const openedAt = readIso150(raw.openedAt, "openedAt");
  const dueAt = readIso150(raw.dueAt, "dueAt");
  const assignee = readText150(raw.assignee, "assignee");
  const channel = readText150(raw.channel, "channel");
  const reopenCount = readInt150(raw.reopenCount, "reopenCount");
  const ticketReference = readText150(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt150(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt150(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso150(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText150(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText150(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt150(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText150(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText150(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt150(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso150(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso150(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText150(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt150(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt150(raw.ticketChecksumSeed, "ticketChecksumSeed");
  return {
    adapterId: defaultTicketConfig.adapterId,
    externalId,
    ticketRef: ticketRef,
    priority: priority,
    queueName: queueName,
    openedAt: openedAt,
    dueAt: dueAt,
    assignee: assignee,
    channel: channel,
    reopenCount: reopenCount,
    ticketReference: ticketReference,
    ticketSequence: ticketSequence,
    ticketWindowDays: ticketWindowDays,
    ticketUpdatedAt: ticketUpdatedAt,
    ticketNote: ticketNote,
    ticketOwnerTeam: ticketOwnerTeam,
    ticketPriority: ticketPriority,
    ticketCorrelationId: ticketCorrelationId,
    ticketBatchKey: ticketBatchKey,
    ticketRevision: ticketRevision,
    ticketCreatedAt: ticketCreatedAt,
    ticketClosedAt: ticketClosedAt,
    ticketRegionCode: ticketRegionCode,
    ticketAttemptBudget: ticketAttemptBudget,
    ticketChecksumSeed: ticketChecksumSeed,
    idempotencyKey: raw.idempotencyKey === undefined ? null : requireIdempotencyKey150(raw.idempotencyKey),
    attributes: cleanAttrs150(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  const dedupeKey = requireIdempotencyKey150(record.idempotencyKey ?? undefined);
  if (dedupeKey.length < 8) throw new RangeError("idempotency key too short for duplicate detection");
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 125,
    maxMs: overrides.maxMs ?? 3200,
  };
}

export function scheduleTicketRetry(job: Job<TicketRecord>, policy: RetryPolicy, now: number): number | null {
  return nextRunAt(job, policy, now);
}

export function serializeTicket(job: Job<TicketRecord>): string {
  const record = job.payload;
  const attributes = Object.entries(record.attributes)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");
  return [
    `id=${encodeURIComponent(job.id)}`,
    `attempt=${job.attempt}`,
    `adapter=${encodeURIComponent(record.adapterId)}`,
    `ticketRef=${encodeURIComponent(String(record.ticketRef))}`,
    `priority=${encodeURIComponent(String(record.priority))}`,
    `queueName=${encodeURIComponent(String(record.queueName))}`,
    `openedAt=${encodeURIComponent(String(record.openedAt))}`,
    `dueAt=${encodeURIComponent(String(record.dueAt))}`,
    `assignee=${encodeURIComponent(String(record.assignee))}`,
    `channel=${encodeURIComponent(String(record.channel))}`,
    `reopenCount=${encodeURIComponent(String(record.reopenCount))}`,
    `ticketReference=${encodeURIComponent(String(record.ticketReference))}`,
    `ticketSequence=${encodeURIComponent(String(record.ticketSequence))}`,
    `ticketWindowDays=${encodeURIComponent(String(record.ticketWindowDays))}`,
    `ticketUpdatedAt=${encodeURIComponent(String(record.ticketUpdatedAt))}`,
    `ticketNote=${encodeURIComponent(String(record.ticketNote))}`,
    `ticketOwnerTeam=${encodeURIComponent(String(record.ticketOwnerTeam))}`,
    `ticketPriority=${encodeURIComponent(String(record.ticketPriority))}`,
    `ticketCorrelationId=${encodeURIComponent(String(record.ticketCorrelationId))}`,
    `ticketBatchKey=${encodeURIComponent(String(record.ticketBatchKey))}`,
    `ticketRevision=${encodeURIComponent(String(record.ticketRevision))}`,
    `ticketCreatedAt=${encodeURIComponent(String(record.ticketCreatedAt))}`,
    `ticketClosedAt=${encodeURIComponent(String(record.ticketClosedAt))}`,
    `ticketRegionCode=${encodeURIComponent(String(record.ticketRegionCode))}`,
    `ticketAttemptBudget=${encodeURIComponent(String(record.ticketAttemptBudget))}`,
    `ticketChecksumSeed=${encodeURIComponent(String(record.ticketChecksumSeed))}`,
    attributes ? `attrs=${attributes}` : "",
  ]
    .filter(Boolean)
    .join("|");
}
