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
  adapterId: "adapter-054",
  endpoint: "https://ingest.example.invalid/helpon-054/tickets",
  sourceSlug: "helpon-054",
  batchSize: 200,
  maxAttempts: 3,
  region: "apj-queue",
  ownerTeam: "tier1",
};

const ATTRIBUTE_KEY_LIMIT54 = 48;
const ATTRIBUTE_VALUE_LIMIT54 = 256;

function readText54(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt54(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum54(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso54(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs54(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT54) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT54) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const TICKETCREATEDAT_WINDOW_DAYS_54 = 45;
const TICKETCREATEDAT_WINDOW_MS_54 = 45 * 86_400_000;

export function isRetryableTicket54(job: Job<TicketRecord>): boolean {
  return job.attempt < retryPolicyForTicket().maxAttempts && job.attempt >= 1;
}

export function normalizeTicket(raw: RawTicket): TicketRecord {
  const externalId = readText54(raw.externalId, "externalId");
  const ticketRef = readText54(raw.ticketRef, "ticketRef");
  const priority = readText54(raw.priority, "priority");
  const queueName = readText54(raw.queueName, "queueName");
  const openedAt = readIso54(raw.openedAt, "openedAt");
  const dueAt = readIso54(raw.dueAt, "dueAt");
  const assignee = readText54(raw.assignee, "assignee");
  const channel = readText54(raw.channel, "channel");
  const reopenCount = readInt54(raw.reopenCount, "reopenCount");
  const ticketReference = readText54(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt54(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt54(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso54(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText54(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText54(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt54(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText54(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText54(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt54(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso54(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso54(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText54(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt54(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt54(raw.ticketChecksumSeed, "ticketChecksumSeed");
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
    attributes: cleanAttrs54(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  const early = Date.parse(record.ticketCreatedAt);
  const late = Date.parse(record.openedAt);
  if (late < early) {
    throw new RangeError("ticketCreatedAt cannot precede openedAt");
  }
  if (late - early > TICKETCREATEDAT_WINDOW_MS_54) {
    throw new RangeError("ticketCreatedAt falls outside the allowed window of 45 days");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
    maxMs: overrides.maxMs ?? 1800,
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
