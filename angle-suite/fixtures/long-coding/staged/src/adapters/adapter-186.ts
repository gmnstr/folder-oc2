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
  adapterId: "adapter-186",
  endpoint: "https://ingest.example.invalid/supportcraft-186/tickets",
  sourceSlug: "supportcraft-186",
  batchSize: 25,
  maxAttempts: 5,
  region: "east-queue",
  ownerTeam: "tier2",
};

const ATTRIBUTE_KEY_LIMIT186 = 72;
const ATTRIBUTE_VALUE_LIMIT186 = 512;

function readText186(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt186(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum186(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso186(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs186(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT186) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT186) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const DUEAT_WINDOW_DAYS_186 = 45;
const DUEAT_WINDOW_MS_186 = 45 * 86_400_000;

export function isRetryableTicket186(job: Job<TicketRecord>): boolean {
  return job.attempt < retryPolicyForTicket().maxAttempts && job.attempt >= 1;
}

export function normalizeTicket(raw: RawTicket): TicketRecord {
  const externalId = readText186(raw.externalId, "externalId");
  const ticketRef = readText186(raw.ticketRef, "ticketRef");
  const priority = readText186(raw.priority, "priority");
  const queueName = readText186(raw.queueName, "queueName");
  const openedAt = readIso186(raw.openedAt, "openedAt");
  const dueAt = readIso186(raw.dueAt, "dueAt");
  const assignee = readText186(raw.assignee, "assignee");
  const channel = readText186(raw.channel, "channel");
  const reopenCount = readInt186(raw.reopenCount, "reopenCount");
  const ticketReference = readText186(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt186(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt186(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso186(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText186(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText186(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt186(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText186(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText186(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt186(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso186(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso186(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText186(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt186(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt186(raw.ticketChecksumSeed, "ticketChecksumSeed");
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
    attributes: cleanAttrs186(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  const early = Date.parse(record.openedAt);
  const late = Date.parse(record.dueAt);
  if (late < early) {
    throw new RangeError("dueAt cannot precede openedAt");
  }
  if (late - early > DUEAT_WINDOW_MS_186) {
    throw new RangeError("dueAt falls outside the allowed window of 45 days");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 75,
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
