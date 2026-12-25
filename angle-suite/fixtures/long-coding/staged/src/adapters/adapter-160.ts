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
  adapterId: "adapter-160",
  endpoint: "https://ingest.example.invalid/clinora-160/appointments",
  sourceSlug: "clinora-160",
  batchSize: 200,
  maxAttempts: 6,
  region: "east-clinic",
  ownerTeam: "scheduling",
};

const ATTRIBUTE_KEY_LIMIT160 = 72;
const ATTRIBUTE_VALUE_LIMIT160 = 384;

function readText160(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt160(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum160(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso160(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs160(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT160) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT160) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_CLINICIANID_160: ReadonlySet<string> = new Set(["telehealth","lab","clinic","home-visit","urgent-care"]);
function isAllowedClinicianId(value: string): boolean {
  return ALLOWED_CLINICIANID_160.has(value.toLowerCase());
}

export function mergeAppointmentConfig160(partial: Partial<AppointmentConfig>): AppointmentConfig {
  return { ...defaultAppointmentConfig, ...partial };
}

export class AdapterAppointment160 {
  readonly config: AppointmentConfig = defaultAppointmentConfig;

  ingest(raw: RawAppointment): AppointmentRecord {
    const externalId = readText160(raw.externalId, "externalId");
    const patientRef = readText160(raw.patientRef, "patientRef");
    const clinicianId = readText160(raw.clinicianId, "clinicianId");
    const startsAt = readIso160(raw.startsAt, "startsAt");
    const endsAt = readIso160(raw.endsAt, "endsAt");
    const bookedAt = readIso160(raw.bookedAt, "bookedAt");
    const durationMinutes = readInt160(raw.durationMinutes, "durationMinutes");
    const locationCode = readText160(raw.locationCode, "locationCode");
    const consentVersion = readText160(raw.consentVersion, "consentVersion");
    const appointmentReference = readText160(raw.appointmentReference, "appointmentReference");
    const appointmentSequence = readInt160(raw.appointmentSequence, "appointmentSequence");
    const appointmentWindowDays = readInt160(raw.appointmentWindowDays, "appointmentWindowDays");
    const appointmentUpdatedAt = readIso160(raw.appointmentUpdatedAt, "appointmentUpdatedAt");
    const appointmentNote = readText160(raw.appointmentNote, "appointmentNote");
    const appointmentOwnerTeam = readText160(raw.appointmentOwnerTeam, "appointmentOwnerTeam");
    const appointmentPriority = readInt160(raw.appointmentPriority, "appointmentPriority");
    const appointmentCorrelationId = readText160(raw.appointmentCorrelationId, "appointmentCorrelationId");
    const appointmentBatchKey = readText160(raw.appointmentBatchKey, "appointmentBatchKey");
    const appointmentRevision = readInt160(raw.appointmentRevision, "appointmentRevision");
    const appointmentCreatedAt = readIso160(raw.appointmentCreatedAt, "appointmentCreatedAt");
    const appointmentClosedAt = readIso160(raw.appointmentClosedAt, "appointmentClosedAt");
    const appointmentRegionCode = readText160(raw.appointmentRegionCode, "appointmentRegionCode");
    const appointmentAttemptBudget = readInt160(raw.appointmentAttemptBudget, "appointmentAttemptBudget");
    const appointmentChecksumSeed = readInt160(raw.appointmentChecksumSeed, "appointmentChecksumSeed");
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
      attributes: cleanAttrs160(raw.attributes),
    };
  }

  check(record: AppointmentRecord): void {
    if (!isAllowedClinicianId(record.clinicianId)) {
      throw new RangeError("clinicianId value is not in the supported allowlist: telehealth, lab, clinic, home-visit, urgent-care");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAppointmentConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 150,
      maxMs: overrides.maxMs ?? 5000,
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

export function createAdapterAppointment160(): AdapterAppointment160 {
  return new AdapterAppointment160();
}
