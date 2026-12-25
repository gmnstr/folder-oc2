import type { Job, RetryPolicy } from "../types.ts";
import { nextRunAt } from "../retry.ts";

export interface AppointmentConfig {
  readonly adapterId: string;
  readonly endpoint: string;
  readonly sourceSlug: string;
  readonly batchSize: number;
  readonly maxAttempts: number;
  readonly region: string;
  readonly ownerTeam: string;
}

export interface RawAppointment {
  readonly externalId: string;
  readonly patientRef: string;
  readonly clinicianId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly bookedAt: string;
  readonly durationMinutes: number;
  readonly locationCode: string;
  readonly consentVersion: string;
  readonly appointmentReference: string;
  readonly appointmentSequence: number;
  readonly appointmentWindowDays: number;
  readonly appointmentUpdatedAt: string;
  readonly appointmentNote: string;
  readonly appointmentOwnerTeam: string;
  readonly appointmentPriority: number;
  readonly appointmentCorrelationId: string;
  readonly appointmentBatchKey: string;
  readonly appointmentRevision: number;
  readonly appointmentCreatedAt: string;
  readonly appointmentClosedAt: string;
  readonly appointmentRegionCode: string;
  readonly appointmentAttemptBudget: number;
  readonly appointmentChecksumSeed: number;
  readonly attributes?: Record<string, string>;
}

export interface AppointmentRecord {
  readonly adapterId: string;
  readonly externalId: string;
  readonly patientRef: string;
  readonly clinicianId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly bookedAt: string;
  readonly durationMinutes: number;
  readonly locationCode: string;
  readonly consentVersion: string;
  readonly appointmentReference: string;
  readonly appointmentSequence: number;
  readonly appointmentWindowDays: number;
  readonly appointmentUpdatedAt: string;
  readonly appointmentNote: string;
  readonly appointmentOwnerTeam: string;
  readonly appointmentPriority: number;
  readonly appointmentCorrelationId: string;
  readonly appointmentBatchKey: string;
  readonly appointmentRevision: number;
  readonly appointmentCreatedAt: string;
  readonly appointmentClosedAt: string;
  readonly appointmentRegionCode: string;
  readonly appointmentAttemptBudget: number;
  readonly appointmentChecksumSeed: number;
  readonly attributes: Readonly<Record<string, string>>;
}

export const defaultAppointmentConfig: AppointmentConfig = {
  adapterId: "adapter-088",
  endpoint: "https://ingest.example.invalid/patientflow-088/appointments",
  sourceSlug: "patientflow-088",
  batchSize: 80,
  maxAttempts: 4,
  region: "south-clinic",
  ownerTeam: "intake",
};

const ATTRIBUTE_KEY_LIMIT88 = 48;
const ATTRIBUTE_VALUE_LIMIT88 = 512;

function readText88(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt88(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum88(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso88(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs88(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT88) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT88) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function checksum88(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("appointmentCorrelationId contains an unsupported character");
    total += code * ((pos % 5) + 1);
  }
  return total % 101;
}

function validateAppointmentCorrelationIdChecksum(value: string): void {
  if (!new RegExp("^[A-Z0-9]{3,10}-[0-9]{2}$").test(value)) {
    throw new RangeError("appointmentCorrelationId is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum88(payload!) !== Number(digits)) {
    throw new RangeError("appointmentCorrelationId checksum check failed (expected modulus 101)");
  }
}

export function withDefaultsAppointment88(raw: Partial<RawAppointment>): Partial<RawAppointment> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export class AdapterAppointment88 {
  readonly config: AppointmentConfig = defaultAppointmentConfig;

  ingest(raw: RawAppointment): AppointmentRecord {
    const externalId = readText88(raw.externalId, "externalId");
    const patientRef = readText88(raw.patientRef, "patientRef");
    const clinicianId = readText88(raw.clinicianId, "clinicianId");
    const startsAt = readIso88(raw.startsAt, "startsAt");
    const endsAt = readIso88(raw.endsAt, "endsAt");
    const bookedAt = readIso88(raw.bookedAt, "bookedAt");
    const durationMinutes = readInt88(raw.durationMinutes, "durationMinutes");
    const locationCode = readText88(raw.locationCode, "locationCode");
    const consentVersion = readText88(raw.consentVersion, "consentVersion");
    const appointmentReference = readText88(raw.appointmentReference, "appointmentReference");
    const appointmentSequence = readInt88(raw.appointmentSequence, "appointmentSequence");
    const appointmentWindowDays = readInt88(raw.appointmentWindowDays, "appointmentWindowDays");
    const appointmentUpdatedAt = readIso88(raw.appointmentUpdatedAt, "appointmentUpdatedAt");
    const appointmentNote = readText88(raw.appointmentNote, "appointmentNote");
    const appointmentOwnerTeam = readText88(raw.appointmentOwnerTeam, "appointmentOwnerTeam");
    const appointmentPriority = readInt88(raw.appointmentPriority, "appointmentPriority");
    const appointmentCorrelationId = readText88(raw.appointmentCorrelationId, "appointmentCorrelationId");
    const appointmentBatchKey = readText88(raw.appointmentBatchKey, "appointmentBatchKey");
    const appointmentRevision = readInt88(raw.appointmentRevision, "appointmentRevision");
    const appointmentCreatedAt = readIso88(raw.appointmentCreatedAt, "appointmentCreatedAt");
    const appointmentClosedAt = readIso88(raw.appointmentClosedAt, "appointmentClosedAt");
    const appointmentRegionCode = readText88(raw.appointmentRegionCode, "appointmentRegionCode");
    const appointmentAttemptBudget = readInt88(raw.appointmentAttemptBudget, "appointmentAttemptBudget");
    const appointmentChecksumSeed = readInt88(raw.appointmentChecksumSeed, "appointmentChecksumSeed");
    return {
      adapterId: defaultAppointmentConfig.adapterId,
      externalId,
      patientRef: patientRef,
      clinicianId: clinicianId,
      startsAt: startsAt,
      endsAt: endsAt,
      bookedAt: bookedAt,
      durationMinutes: durationMinutes,
      locationCode: locationCode,
      consentVersion: consentVersion,
      appointmentReference: appointmentReference,
      appointmentSequence: appointmentSequence,
      appointmentWindowDays: appointmentWindowDays,
      appointmentUpdatedAt: appointmentUpdatedAt,
      appointmentNote: appointmentNote,
      appointmentOwnerTeam: appointmentOwnerTeam,
      appointmentPriority: appointmentPriority,
      appointmentCorrelationId: appointmentCorrelationId,
      appointmentBatchKey: appointmentBatchKey,
      appointmentRevision: appointmentRevision,
      appointmentCreatedAt: appointmentCreatedAt,
      appointmentClosedAt: appointmentClosedAt,
      appointmentRegionCode: appointmentRegionCode,
      appointmentAttemptBudget: appointmentAttemptBudget,
      appointmentChecksumSeed: appointmentChecksumSeed,
      attributes: cleanAttrs88(raw.attributes),
    };
  }

  check(record: AppointmentRecord): void {
    validateAppointmentCorrelationIdChecksum(record.appointmentCorrelationId);
    if (record.appointmentCorrelationId.length < 5) throw new RangeError("appointmentCorrelationId is too short for checksum verification");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAppointmentConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 250,
      maxMs: overrides.maxMs ?? 1800,
    };
  }

  resume(job: Job<AppointmentRecord>, policy: RetryPolicy, now: number): number | null {
    return nextRunAt(job, policy, now);
  }

  encode(job: Job<AppointmentRecord>): string {
    const record = job.payload;
    const attributes = Object.entries(record.attributes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    return [
      `id=${encodeURIComponent(job.id)}`,
      `attempt=${job.attempt}`,
      `adapter=${encodeURIComponent(record.adapterId)}`,
      `patientRef=${encodeURIComponent(String(record.patientRef))}`,
      `clinicianId=${encodeURIComponent(String(record.clinicianId))}`,
      `startsAt=${encodeURIComponent(String(record.startsAt))}`,
      `endsAt=${encodeURIComponent(String(record.endsAt))}`,
      `bookedAt=${encodeURIComponent(String(record.bookedAt))}`,
      `durationMinutes=${encodeURIComponent(String(record.durationMinutes))}`,
      `locationCode=${encodeURIComponent(String(record.locationCode))}`,
      `consentVersion=${encodeURIComponent(String(record.consentVersion))}`,
      `appointmentReference=${encodeURIComponent(String(record.appointmentReference))}`,
      `appointmentSequence=${encodeURIComponent(String(record.appointmentSequence))}`,
      `appointmentWindowDays=${encodeURIComponent(String(record.appointmentWindowDays))}`,
      `appointmentUpdatedAt=${encodeURIComponent(String(record.appointmentUpdatedAt))}`,
      `appointmentNote=${encodeURIComponent(String(record.appointmentNote))}`,
      `appointmentOwnerTeam=${encodeURIComponent(String(record.appointmentOwnerTeam))}`,
      `appointmentPriority=${encodeURIComponent(String(record.appointmentPriority))}`,
      `appointmentCorrelationId=${encodeURIComponent(String(record.appointmentCorrelationId))}`,
      `appointmentBatchKey=${encodeURIComponent(String(record.appointmentBatchKey))}`,
      `appointmentRevision=${encodeURIComponent(String(record.appointmentRevision))}`,
      `appointmentCreatedAt=${encodeURIComponent(String(record.appointmentCreatedAt))}`,
      `appointmentClosedAt=${encodeURIComponent(String(record.appointmentClosedAt))}`,
      `appointmentRegionCode=${encodeURIComponent(String(record.appointmentRegionCode))}`,
      `appointmentAttemptBudget=${encodeURIComponent(String(record.appointmentAttemptBudget))}`,
      `appointmentChecksumSeed=${encodeURIComponent(String(record.appointmentChecksumSeed))}`,
      attributes ? `attrs=${attributes}` : "",
    ]
      .filter(Boolean)
      .join("|");
  }
}

export function createAdapterAppointment88(): AdapterAppointment88 {
  return new AdapterAppointment88();
}
