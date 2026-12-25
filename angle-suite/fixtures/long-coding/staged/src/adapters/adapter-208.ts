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
  adapterId: "adapter-208",
  endpoint: "https://ingest.example.invalid/carecove-208/appointments",
  sourceSlug: "carecove-208",
  batchSize: 200,
  maxAttempts: 4,
  region: "south-clinic",
  ownerTeam: "intake",
};

const ATTRIBUTE_KEY_LIMIT208 = 72;
const ATTRIBUTE_VALUE_LIMIT208 = 256;

function readText208(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt208(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum208(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso208(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs208(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT208) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT208) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

function checksum208(value: string): number {
  let total = 0;
  for (let pos = 0; pos < value.length; pos += 1) {
    const code = value.charCodeAt(pos);
    if (code < 32 || code > 126) throw new RangeError("patientRef contains an unsupported character");
    total += code * ((pos % 7) + 1);
  }
  return total % 101;
}

function validatePatientRefChecksum(value: string): void {
  if (!new RegExp("^[A-Z0-9]{3,10}-[0-9]{2}$").test(value)) {
    throw new RangeError("patientRef is malformed for checksum validation");
  }
  const [payload, digits] = value.split("-");
  if (checksum208(payload!) !== Number(digits)) {
    throw new RangeError("patientRef checksum check failed (expected modulus 101)");
  }
}

export function withDefaultsAppointment208(raw: Partial<RawAppointment>): Partial<RawAppointment> {
  return {
    ...raw,
    externalId: raw.externalId?.trim(),
  };
}

export class AdapterAppointment208 {
  readonly config: AppointmentConfig = defaultAppointmentConfig;

  ingest(raw: RawAppointment): AppointmentRecord {
    const externalId = readText208(raw.externalId, "externalId");
    const patientRef = readText208(raw.patientRef, "patientRef");
    const clinicianId = readText208(raw.clinicianId, "clinicianId");
    const startsAt = readIso208(raw.startsAt, "startsAt");
    const endsAt = readIso208(raw.endsAt, "endsAt");
    const bookedAt = readIso208(raw.bookedAt, "bookedAt");
    const durationMinutes = readInt208(raw.durationMinutes, "durationMinutes");
    const locationCode = readText208(raw.locationCode, "locationCode");
    const consentVersion = readText208(raw.consentVersion, "consentVersion");
    const appointmentReference = readText208(raw.appointmentReference, "appointmentReference");
    const appointmentSequence = readInt208(raw.appointmentSequence, "appointmentSequence");
    const appointmentWindowDays = readInt208(raw.appointmentWindowDays, "appointmentWindowDays");
    const appointmentUpdatedAt = readIso208(raw.appointmentUpdatedAt, "appointmentUpdatedAt");
    const appointmentNote = readText208(raw.appointmentNote, "appointmentNote");
    const appointmentOwnerTeam = readText208(raw.appointmentOwnerTeam, "appointmentOwnerTeam");
    const appointmentPriority = readInt208(raw.appointmentPriority, "appointmentPriority");
    const appointmentCorrelationId = readText208(raw.appointmentCorrelationId, "appointmentCorrelationId");
    const appointmentBatchKey = readText208(raw.appointmentBatchKey, "appointmentBatchKey");
    const appointmentRevision = readInt208(raw.appointmentRevision, "appointmentRevision");
    const appointmentCreatedAt = readIso208(raw.appointmentCreatedAt, "appointmentCreatedAt");
    const appointmentClosedAt = readIso208(raw.appointmentClosedAt, "appointmentClosedAt");
    const appointmentRegionCode = readText208(raw.appointmentRegionCode, "appointmentRegionCode");
    const appointmentAttemptBudget = readInt208(raw.appointmentAttemptBudget, "appointmentAttemptBudget");
    const appointmentChecksumSeed = readInt208(raw.appointmentChecksumSeed, "appointmentChecksumSeed");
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
      attributes: cleanAttrs208(raw.attributes),
    };
  }

  check(record: AppointmentRecord): void {
    validatePatientRefChecksum(record.patientRef);
    if (record.patientRef.length < 5) throw new RangeError("patientRef is too short for checksum verification");
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAppointmentConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 75,
      maxMs: overrides.maxMs ?? 3200,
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

export function createAdapterAppointment208(): AdapterAppointment208 {
  return new AdapterAppointment208();
}
