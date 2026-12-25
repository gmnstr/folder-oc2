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
  adapterId: "adapter-174",
  endpoint: "https://ingest.example.invalid/deskline-174/tickets",
  sourceSlug: "deskline-174",
  batchSize: 57,
  maxAttempts: 3,
  region: "apj-queue",
  ownerTeam: "triage",
};

const ATTRIBUTE_KEY_LIMIT174 = 48;
const ATTRIBUTE_VALUE_LIMIT174 = 512;

function readText174(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt174(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum174(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso174(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs174(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT174) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT174) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const OPENEDAT_WINDOW_DAYS_174 = 60;
const OPENEDAT_WINDOW_MS_174 = 60 * 86_400_000;

export function describeTicket174(): Record<string, string | number> {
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
  const externalId = readText174(raw.externalId, "externalId");
  const ticketRef = readText174(raw.ticketRef, "ticketRef");
  const priority = readText174(raw.priority, "priority");
  const queueName = readText174(raw.queueName, "queueName");
  const openedAt = readIso174(raw.openedAt, "openedAt");
  const dueAt = readIso174(raw.dueAt, "dueAt");
  const assignee = readText174(raw.assignee, "assignee");
  const channel = readText174(raw.channel, "channel");
  const reopenCount = readInt174(raw.reopenCount, "reopenCount");
  const ticketReference = readText174(raw.ticketReference, "ticketReference");
  const ticketSequence = readInt174(raw.ticketSequence, "ticketSequence");
  const ticketWindowDays = readInt174(raw.ticketWindowDays, "ticketWindowDays");
  const ticketUpdatedAt = readIso174(raw.ticketUpdatedAt, "ticketUpdatedAt");
  const ticketNote = readText174(raw.ticketNote, "ticketNote");
  const ticketOwnerTeam = readText174(raw.ticketOwnerTeam, "ticketOwnerTeam");
  const ticketPriority = readInt174(raw.ticketPriority, "ticketPriority");
  const ticketCorrelationId = readText174(raw.ticketCorrelationId, "ticketCorrelationId");
  const ticketBatchKey = readText174(raw.ticketBatchKey, "ticketBatchKey");
  const ticketRevision = readInt174(raw.ticketRevision, "ticketRevision");
  const ticketCreatedAt = readIso174(raw.ticketCreatedAt, "ticketCreatedAt");
  const ticketClosedAt = readIso174(raw.ticketClosedAt, "ticketClosedAt");
  const ticketRegionCode = readText174(raw.ticketRegionCode, "ticketRegionCode");
  const ticketAttemptBudget = readInt174(raw.ticketAttemptBudget, "ticketAttemptBudget");
  const ticketChecksumSeed = readInt174(raw.ticketChecksumSeed, "ticketChecksumSeed");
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
    attributes: cleanAttrs174(raw.attributes),
  };
}

export function validateTicket(record: TicketRecord): void {
  const early = Date.parse(record.dueAt);
  const late = Date.parse(record.openedAt);
  if (late < early) {
    throw new RangeError("openedAt cannot precede dueAt");
  }
  if (late - early > OPENEDAT_WINDOW_MS_174) {
    throw new RangeError("openedAt falls outside the allowed window of 60 days");
  }
}

export function retryPolicyForTicket(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
  return {
    maxAttempts: overrides.maxAttempts ?? defaultTicketConfig.maxAttempts,
    baseMs: overrides.baseMs ?? 75,
    maxMs: overrides.maxMs ?? 2500,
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
