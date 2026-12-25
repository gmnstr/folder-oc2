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
  adapterId: "adapter-042",
  endpoint: "https://ingest.example.invalid/queuelight-042/tickets",
  sourceSlug: "queuelight-042",
  batchSize: 40,
  maxAttempts: 6,
  region: "east-queue",
  ownerTeam: "incident-response",
};

const ATTRIBUTE_KEY_LIMIT42 = 64;
const ATTRIBUTE_VALUE_LIMIT42 = 512;

function readText42(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt42(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum42(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso42(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs42(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT42) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT42) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const TICKETUPDATEDAT_WINDOW_DAYS_42 = 60;
const TICKETUPDATEDAT_WINDOW_MS_42 = 60 * 86_400_000;

export function describeTicket42(): Record<string, string | number> {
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
  const externalId = readText42(raw.externalId, "externalId");
  const ticketRef = readText42(raw.ticketRef, "ticketRef");
  const priority = readText42(raw.priority, "priority");
  const queueName = readText42(raw.queueName, "queueName");
  const openedAt = readIso42(raw.openedAt, "openedAt");
  const dueAt = readIso42(raw.dueAt, "dueAt");
  const assignee = readText42(raw.assignee, "assignee");
  const channel = readText42(raw.channel, "channel");
  const reopenCount = readInt42(raw.reopenCount, "reopenCount");
  const ticketReference = readText42(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt42(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt42(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso42(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText42(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText42(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt42(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText42(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText42(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt42(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso42(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso42(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText42(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt42(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt42(raw.ticketChecksumSeed, "ticketChecksumSeed");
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
    attributes: cleanAttrs42(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  const early = Date.parse(record.ticketUpdatedAt);
  const late = Date.parse(record.openedAt);
  if (late < early) {
    throw new RangeError("ticketUpdatedAt cannot precede openedAt");
  }
  if (late - early > TICKETUPDATEDAT_WINDOW_MS_42) {
    throw new RangeError("ticketUpdatedAt falls outside the allowed window of 60 days");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 250,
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
