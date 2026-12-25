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
  adapterId: "adapter-040",
  endpoint: "https://ingest.example.invalid/patientflow-040/appointments",
  sourceSlug: "patientflow-040",
  batchSize: 80,
  maxAttempts: 5,
  region: "central-clinic",
  ownerTeam: "scheduling",
};

const ATTRIBUTE_KEY_LIMIT40 = 64;
const ATTRIBUTE_VALUE_LIMIT40 = 384;

function readText40(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value.trim();
}

function readInt40(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new TypeError(`${field} must be a safe integer`);
  return value;
}

function readNum40(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`);
  return value;
}

function readIso40(value: unknown, field: string): string {
  const at = Date.parse(value);
  if (Number.isNaN(at)) throw new RangeError(`${field} must be an ISO-8601 timestamp`);
  return new Date(at).toISOString();
}

function cleanAttrs40(attributes?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attributes) return out;
  for (const key of Object.keys(attributes).sort()) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (trimmedKey.length > ATTRIBUTE_KEY_LIMIT40) throw new RangeError("attribute key too long");
    const value = attributes[key];
    if (value === undefined) continue;
    if (value.length > ATTRIBUTE_VALUE_LIMIT40) throw new RangeError("attribute value too long");
    out[trimmedKey] = value;
  }
  return out;
}

const ALLOWED_APPOINTMENTCORRELATIONID_40: ReadonlySet<string> = new Set(["home-visit","clinic","lab","telehealth","urgent-care"]);
function isAllowedAppointmentCorrelationId(value: string): boolean {
  return ALLOWED_APPOINTMENTCORRELATIONID_40.has(value.toLowerCase());
}

export function isRetryableAppointment40(job: Job<AppointmentRecord>): boolean {
  return job.attempt < defaultAppointmentConfig.maxAttempts && job.attempt >= 1;
}

export class AdapterAppointment40 {
  readonly config: AppointmentConfig = defaultAppointmentConfig;

  ingest(raw: RawAppointment): AppointmentRecord {
    const externalId = readText40(raw.externalId, "externalId");
    const patientRef = readText40(raw.patientRef, "patientRef");
    const clinicianId = readText40(raw.clinicianId, "clinicianId");
    const startsAt = readIso40(raw.startsAt, "startsAt");
    const endsAt = readIso40(raw.endsAt, "endsAt");
    const bookedAt = readIso40(raw.bookedAt, "bookedAt");
    const durationMinutes = readInt40(raw.durationMinutes, "durationMinutes");
    const locationCode = readText40(raw.locationCode, "locationCode");
    const consentVersion = readText40(raw.consentVersion, "consentVersion");
    const appointmentReference = readText40(raw.appointmentReference, "appointmentReference");
    const appointmentSequence = readInt40(raw.appointmentSequence, "appointmentSequence");
    const appointmentWindowDays = readInt40(raw.appointmentWindowDays, "appointmentWindowDays");
    const appointmentUpdatedAt = readIso40(raw.appointmentUpdatedAt, "appointmentUpdatedAt");
    const appointmentNote = readText40(raw.appointmentNote, "appointmentNote");
    const appointmentOwnerTeam = readText40(raw.appointmentOwnerTeam, "appointmentOwnerTeam");
    const appointmentPriority = readInt40(raw.appointmentPriority, "appointmentPriority");
    const appointmentCorrelationId = readText40(raw.appointmentCorrelationId, "appointmentCorrelationId");
    const appointmentBatchKey = readText40(raw.appointmentBatchKey, "appointmentBatchKey");
    const appointmentRevision = readInt40(raw.appointmentRevision, "appointmentRevision");
    const appointmentCreatedAt = readIso40(raw.appointmentCreatedAt, "appointmentCreatedAt");
    const appointmentClosedAt = readIso40(raw.appointmentClosedAt, "appointmentClosedAt");
    const appointmentRegionCode = readText40(raw.appointmentRegionCode, "appointmentRegionCode");
    const appointmentAttemptBudget = readInt40(raw.appointmentAttemptBudget, "appointmentAttemptBudget");
    const appointmentChecksumSeed = readInt40(raw.appointmentChecksumSeed, "appointmentChecksumSeed");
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
      attributes: cleanAttrs40(raw.attributes),
    };
  }

  check(record: AppointmentRecord): void {
    if (!isAllowedAppointmentCorrelationId(record.appointmentCorrelationId)) {
      throw new RangeError("appointmentCorrelationId value is not in the supported allowlist: home-visit, clinic, lab, telehealth, urgent-care");
    }
  }

  policy(overrides: Partial<RetryPolicy> = {}): RetryPolicy {
    return {
      maxAttempts: overrides.maxAttempts ?? defaultAppointmentConfig.maxAttempts,
      baseMs: overrides.baseMs ?? 50,
      maxMs: overrides.maxMs ?? 2500,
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

export function createAdapterAppointment40(): AdapterAppointment40 {
  return new AdapterAppointment40();
}
