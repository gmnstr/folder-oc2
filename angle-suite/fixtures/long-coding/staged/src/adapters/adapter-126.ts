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
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultTicketConfig: TicketConfig = {
  adapterId: "adapter-126",
  endpoint: "https://ingest.example.invalid/deskline-126/tickets",
  sourceSlug: "deskline-126",
  batchSize: 57,
  maxAttempts: 5,
  region: "east-queue",
  ownerTeam: "tier2",
};

const ATTRIBUTE_KEY_LIMIT126 = 48;
const ATTRIBUTE_VALUE_LIMIT126 = 384;

function readText126(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt126(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum126(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso126(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs126(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT126) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT126) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function canonicalPriority(value: string): string {
  const trimmed = value.trim().replace(/ +/g, " ");
  if (trimmed.length === 0 || trimmed.length > 80) {
    throw new RangeError("priority has an invalid canonical length");
  }
  return trimmed.toUpperCase();
}

export function describeTicket126(): Record<string, string | number> {
  return {
    adapterId: defaultTicketConfig.adapterId,
    endpoint: defaultTicketConfig.endpoint,
    sourceSlug: defaultTicketConfig.sourceSlug,
    batchSize: defaultTicketConfig.batchSize,
    maxAttempts: defaultTicketConfig.maxAttempts,
    region: defaultTicketConfig.region,
  };
}

export function normalizeTicket(raw: RawTicket): TicketRecord {
  const externalId = readText126(raw.externalId, "externalId");
  const ticketRef = readText126(raw.ticketRef, "ticketRef");
  const priority = readText126(raw.priority, "priority");
  const queueName = readText126(raw.queueName, "queueName");
  const openedAt = readIso126(raw.openedAt, "openedAt");
  const dueAt = readIso126(raw.dueAt, "dueAt");
  const assignee = readText126(raw.assignee, "assignee");
  const channel = readText126(raw.channel, "channel");
  const reopenCount = readInt126(raw.reopenCount, "reopenCount");
  const ticketReference = readText126(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt126(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt126(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso126(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText126(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText126(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt126(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText126(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText126(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt126(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso126(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso126(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText126(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt126(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt126(raw.ticketChecksumSeed, "ticketChecksumSeed");
  return {
    adapterId: defaultTicketConfig.adapterId,
    externalId,
    ticketRef: ticketRef,
    priority: canonicalPriority(raw.priority),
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
    attributes: cleanAttrs126(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  if (record.priority !== canonicalPriority(record.priority)) {
    throw new RangeError("priority is not canonicalized");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 150,
    maxMs: overrides.maxMs ?? 5000,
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
