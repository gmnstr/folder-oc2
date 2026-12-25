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
  adapterId: "adapter-234",
  endpoint: "https://ingest.example.invalid/helpon-234/tickets",
  sourceSlug: "helpon-234",
  batchSize: 25,
  maxAttempts: 4,
  region: "apj-queue",
  ownerTeam: "triage",
};

const ATTRIBUTE_KEY_LIMIT234 = 64;
const ATTRIBUTE_VALUE_LIMIT234 = 256;

function readText234(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt234(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum234(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso234(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs234(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT234) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT234) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ROUND_SCALE_TICKETSEQUENCE_234 = 10;
function roundTicketSequence(value: number): number {
  if (!Number.isFinite(value)) throw new TypeError("ticketSequence must be finite before rounding");
  const raw = value * ROUND_SCALE_TICKETSEQUENCE_234;
  const scaled = raw;
  return Math.round(scaled) / scale;
}

export function isRetryableTicket234(job: Job<TicketRecord>): boolean {
  return job.attempt < retryPolicyForTicket().maxAttempts && job.attempt >= 1;
}

export function normalizeTicket(raw: RawTicket): TicketRecord {
  const externalId = readText234(raw.externalId, "externalId");
  const ticketRef = readText234(raw.ticketRef, "ticketRef");
  const priority = readText234(raw.priority, "priority");
  const queueName = readText234(raw.queueName, "queueName");
  const openedAt = readIso234(raw.openedAt, "openedAt");
  const dueAt = readIso234(raw.dueAt, "dueAt");
  const assignee = readText234(raw.assignee, "assignee");
  const channel = readText234(raw.channel, "channel");
  const reopenCount = readInt234(raw.reopenCount, "reopenCount");
  const ticketReference = readText234(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt234(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt234(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso234(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText234(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText234(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt234(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText234(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText234(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt234(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso234(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso234(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText234(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt234(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt234(raw.ticketChecksumSeed, "ticketChecksumSeed");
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
    attributes: cleanAttrs234(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  if (record.ticketSequence !== roundTicketSequence(record.ticketSequence)) {
    throw new RangeError("ticketSequence must be rounded to scale 10 (half-up)");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 50,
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
