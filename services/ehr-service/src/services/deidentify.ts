// R6 / FX-020 (RES-001, RES-002) — THE single de-identification mechanism.
//
// One mechanism (R6 lesson 1): one identifier drop-list, one date rule,
// one free-text scrubber, one salt regime. The two real call sites (cohort
// export and portal query execution) share this function — if they ever
// genuinely cannot share it, they must still share IDENTIFIER_KEYS below,
// never independently-maintained lists that drift apart exactly like the
// 12-key vs 25-key lists did before.
//
// Design rules carried forward:
// - Required accessor + tenant (lesson 3): omission throws, never skips.
// - Salts fail closed at boot (R1 ENCRYPTION_KEY pattern): missing short,
//   default-shaped, or identical salts throw outside dev. Per-tenant salts
//   are HMAC-derived from the boot-gated globals (a real secret-manager
//   service does not exist in this codebase — recorded in DECISIONS_NEEDED).
// - Free text is SUSPENDED (dropped) by default; scrubbing is explicit
//   opt-in per call, and the committed battery (r6-deidentify.spec.ts)
//   floors scrubber recall at 0.95 — a weakened scrubber fails the suite,
//   which is the suspension mechanism, not a silent leak.
// - Small cells suppress: batches below minRows return no records.
import { createHmac, randomBytes } from 'crypto';

export interface DeidAccessor {
  userId: string;
  role: string;
}

export interface DeidSalts {
  pseudoSalt: string;
  dateSalt: string;
}

export interface DeidLinkage {
  /** Named ethics approval permitting cross-export linkage. */
  approvedBy: string;
  /** Stable scope string (e.g. ethics reference) — same scope links. */
  scope: string;
  purpose: string;
}

export interface DeidContext {
  accessor: DeidAccessor;
  tenantId: string;
  salts: DeidSalts;
  /** 'drop' (suspend free text) is the safe default; 'scrub' is explicit. */
  freeText?: 'scrub' | 'drop';
  /** Per-export linkage control; absent = fresh random scope (unlinkable). */
  exportId?: string;
  linkage?: DeidLinkage;
  allowAnonymous?: boolean;
}

export interface ScrubResult {
  text: string;
  redactions: number;
}

export interface DeidBatch {
  records: Record<string, any>[];
  suppressed: boolean;
  totalInput: number;
  minRows: number;
  freeTextSuspended: boolean;
}

// ── One identifier list (superset of both legacy lists + audit leaks) ─────

const IDENTIFIER_KEY_SET = new Set(
  [
    // names
    'name', 'full_name', 'first_name', 'middle_name', 'last_name', 'surname',
    'given_name', 'initials', 'patient_name', 'guardian_name', 'next_of_kin',
    'nok_name', 'nok_phone', 'emergency_contact', 'guardian', 'guardian_phone',
    // birth (handled explicitly below -> age_band, then dropped)
    // contact
    'phone', 'phone_number', 'mobile', 'telephone', 'fax', 'email', 'email_address',
    // geography — all sub-national geography is identifying here
    'address', 'street_address', 'street', 'city', 'ward', 'district', 'province',
    'zip', 'zipcode', 'zip_code', 'postal_code', 'postalcode', 'location', 'village',
    'town', 'country',
    // government / institutional numbers
    'national_id', 'passport_number', 'medical_record_number', 'patient_id',
    'registration_number', 'account_number', 'certificate_number', 'license_number',
    'vehicle_id', 'health_id', 'file_number', 'mrn', 'ssn', 'social_security',
    // device / photo / biometric / network
    'photo', 'photo_url', 'avatar_url', 'biometric', 'fingerprint', 'device_id',
    'ip_address', 'mac_address', 'imei', 'url', 'website',
    // facility (identifying care site)
    'facility_id', 'facility_name', 'clinic_id', 'clinic_name', 'hospital',
    // row identifiers (replaced by pseudo_id)
    'id', 'uuid', 'row_id', 'record_id', 'encounter_id', 'visit_id',
  ].map((k) => k.toLowerCase()),
);

export const IDENTIFIER_KEYS: readonly string[] = [...IDENTIFIER_KEY_SET];

/** Fields treated as free text (scrubbed or dropped, never passed raw). */
const FREETEXT_KEYS = new Set(
  [
    'clinical_notes', 'notes', 'event_description', 'description', 'narrative',
    'chief_complaint', 'presenting_complaint', 'history_of_present_illness',
    'past_medical_history', 'assessment', 'plan', 'examination_findings',
    'impression', 'summary', 'remarks', 'comments', 'feedback', 'message',
  ].map((k) => k.toLowerCase()),
);

/** Keys whose values are dates/truncation targets (year-only, Safe Harbor). */
const DATE_LIKE = /(_date$|_at$|_dob$|^dob$|date_of_birth|admission_date|discharge_date|visit_date|report_date|test_date|sample_date|result_date)/i;

// ── Salts ──────────────────────────────────────────────────────────────────

const SALT_DENYLIST = [
  'default', 'change-in-prod', 'change_me', 'changeme', 'password',
  '123456', 'qwerty', 'letmein', 'example', 'placeholder', 'todo', 'xxx',
];

function isDevEnv(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

/**
 * Validate the research salt pair. Outside dev: both required, ≥32 chars,
 * distinct from each other, and free of default/placeholder markers.
 * Throws fail-closed — the app boot check and both services share this.
 */
export function requireResearchSalts(env: NodeJS.ProcessEnv = process.env): DeidSalts {
  const pseudoSalt = (env.RESEARCH_PSEUDO_ID_SALT || '').trim();
  const dateSalt = (env.RESEARCH_DATE_SHIFT_SALT || '').trim();
  if (isDevEnv(env)) {
    if (!pseudoSalt || !dateSalt) {
      throw new Error(
        'Research salts are required even in dev (pass explicit test salts — never rely on defaults).',
      );
    }
    return { pseudoSalt, dateSalt };
  }
  for (const [name, value] of [
    ['RESEARCH_PSEUDO_ID_SALT', pseudoSalt],
    ['RESEARCH_DATE_SHIFT_SALT', dateSalt],
  ] as const) {
    if (!value) {
      throw new Error(
        `${name} is required in non-development environments (refuses to boot without real per-deployment secrets).`,
      );
    }
    if (value.length < 32) {
      throw new Error(`${name} must be at least 32 characters in non-development environments.`);
    }
    const lowered = value.toLowerCase();
    const hit = SALT_DENYLIST.find((marker) => lowered.includes(marker));
    if (hit) {
      throw new Error(
        `${name} looks like a placeholder (contains "${hit}") — refuses to boot with a default-shaped secret.`,
      );
    }
  }
  if (pseudoSalt === dateSalt) {
    throw new Error('Research pseudo-ID and date-shift salts must be distinct values.');
  }
  return { pseudoSalt, dateSalt };
}

/** Per-tenant salt derivation (HMAC of the boot-gated global). */
export function deriveTenantSalt(globalPseudoSalt: string, tenantId: string): string {
  if (!tenantId) throw new Error('De-identification requires a tenantId (per-tenant salt derivation).');
  return createHmac('sha256', globalPseudoSalt).update(`tenant:${tenantId}`).digest('hex');
}

/** Pseudo-ID: HMAC keyed by tenant salt over patient + scope. */
export function computePseudoId(patientId: string, tenantSalt: string, scope: string): string {
  if (!patientId) throw new Error('De-identification requires a patient identifier (or explicit allowAnonymous).');
  if (!scope) throw new Error('Pseudo-ID requires a non-empty scope (per-export random or approved linkage scope).');
  return createHmac('sha256', tenantSalt).update(`${patientId}:${scope}`).digest('hex').substring(0, 16);
}

// ── Free-text scrubber ─────────────────────────────────────────────────────

/** Escape for literal alternation. */
function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface KnownEntities {
  names?: string[];
  places?: string[];
  phones?: string[];
}

/**
 * Pattern-based PHI scrubber. Known record entities first (longest first),
 * then generic patterns for every audit-named category. Returns redaction
 * count so callers/tests can measure recall on a seeded battery.
 * This is a best-effort layer — free text is DROPPED by default and only
 * scrubbed on explicit opt-in, with the 0.95 battery floor enforced in spec.
 */
export function scrubFreeText(text: string, known: KnownEntities = {}): ScrubResult {
  let out = String(text ?? '');
  let redactions = 0;
  const cut = (re: RegExp, tag: string) => {
    out = out.replace(re, (...args: any[]) => {
      const m: string = args[0] ?? '';
      if (!m) return m;
      redactions++;
      return `[REDACTED:${tag}]`;
    });
  };

  const knownAll: Array<[string, string]> = [
    ...(known.names ?? []).map((n) => [n, 'NAME'] as [string, string]),
    ...(known.places ?? []).map((p) => [p, 'PLACE'] as [string, string]),
    ...(known.phones ?? []).map((p) => [p, 'PHONE'] as [string, string]),
  ]
    .filter(([v]) => v && v.trim().length > 1)
    .sort((a, b) => b[0].length - a[0].length);
  for (const [value, tag] of knownAll) {
    cut(new RegExp(esc(value), 'gi'), tag);
  }

  // titled names the record may not list
  cut(/\b(?:Mr|Mrs|Ms|Miss|Dr|Prof)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g, 'NAME');
  // R9 / B-017: bare person names via report cues ("X said/reported ...").
  // Clinical shorthand rarely capitalizes a non-name before these verbs.
  // Bare role/family words are stoplisted (they are not identifiers and
  // redacting them would only degrade readability); on any other ambiguity
  // the rule redacts (fail closed toward privacy).
  {
    const cues = 'said|says|reported|reports|complained|complains|stated|states|mentioned|denied|denies|told|asked';
    const notNames = new Set([
      'nurse', 'doctor', 'clinician', 'pharmacist', 'patient', 'mother', 'father',
      'sister', 'brother', 'wife', 'husband', 'son', 'daughter', 'baby', 'child',
      'midwife', 'aide', 'officer', 'clerk',
    ]);
    const cueRe = new RegExp(`\\b([A-Z][a-z]{2,})(?:\\s+([A-Z][a-z]{2,}))?\\s+(${cues})\\b`, 'g');
    out = out.replace(cueRe, (...args: any[]) => {
      const full: string = args[0] ?? '';
      const first: string = args[1] ?? '';
      const second: string | undefined = args[2];
      const cue: string = args[3] ?? '';
      if (!first) return full;
      if (!second && notNames.has(first.toLowerCase())) return full;
      redactions++;
      return `[REDACTED:NAME] ${cue}`;
    });
  }
  // emails, URLs, IPs
  cut(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, 'EMAIL');
  cut(/https?:\/\/[^\s,;)"']+|www\.[^\s,;)"']+/gi, 'URL');
  cut(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'IP');
  // phones: leading +/00, separator runs, or long digit runs
  cut(/\+\d[\d\s().\-]{6,}\d/g, 'PHONE');
  cut(/\(?\d{3,4}\)?[\s.\-]\d[\d\s.\-]{5,}\d/g, 'PHONE');
  // ID numbers: 10-16 digit runs (national ID, account, long serials)
  cut(/\b\d{10,16}\b/g, 'ID-NUMBER');
  // passports: 1-2 letters + 6-9 digits
  cut(/\b[A-Z]{1,2}\d{6,9}\b/g, 'PASSPORT');
  // licence-style letter + 6-9 digits
  cut(/\b[A-Z]\d{6,9}\b/g, 'ID-NUMBER');
  // serial shapes without cues: double-dash codes (BC-2019-88412) and
  // letter-runs glued to 4+ digits. Deliberately NOT matching short
  // clinical tokens (COVID-19, ICD-10, T2DM, E11, drug abbreviations):
  // those have <4 trailing digits or a single short numeric group.
  cut(/\b[A-Z]{2,}-\d{2,}-\d{2,}\b/g, 'SERIAL');
  cut(/\b[A-Z]{2,}\d{4,}\b/g, 'SERIAL');
  // number-plate shape without cue (ABC 1234 D)
  cut(/\b[A-Z]{2,3}\s+\d{2,4}\s+[A-Z]\b/g, 'VEHICLE');
  // device / serial cues
  cut(/\b(?:IMEI|device(?:\s+ID)?|serial(?:\s+(?:no|number))?)\s*[:#\-]?\s*([A-Z0-9][\w\-/]{5,})/gi, 'DEVICE');
  // certificate cues
  cut(/\b(?:birth\s+cert(?:ificate)?|certificate|cert\.?)(?:\s*(?:no|number|#|:))?\s*[:#]?\s*([A-Z0-9][\w\-/]{3,})/gi, 'CERTIFICATE');
  // vehicle cues
  cut(/\b(?:vehicle|car|registration|reg\.?(?:\s*(?:no|number))?)\s*[:#]?\s*([A-Z0-9][A-Z0-9\s\-]{3,12}[A-Z0-9])/gi, 'VEHICLE');
  // photo filenames
  cut(/\b[\w\-]+\.(?:jpg|jpeg|png|gif|bmp|dcm)\b/gi, 'PHOTO');
  cut(/\b(?:photo|photograph|picture|image)\s+(?:attached|enclosed|appended|see|ref)\b[^.\n]{0,40}/gi, 'PHOTO-REF');
  // biometrics
  cut(/\b(?:fingerprint|thumbprint|thumb\s*print|finger\s*print|biometric\w*|retina\s*scan|iris\s*scan)\b/gi, 'BIOMETRIC');
  // ages 90+ (Safe Harbor cap marker)
  cut(/\b(?:9\d|1\d{2})\s*(?:-?year-?old|years?\s+old|y\.?o\.?|yo\b)/gi, 'AGE-90+');
  cut(/\bage\s+(9\d|1\d{2})\b/gi, 'AGE-90+');
  // dates: ISO, D/M/Y, written month
  cut(/\b\d{4}-\d{2}-\d{2}\b/g, 'DATE');
  cut(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, 'DATE');
  cut(/\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}\b/gi, 'DATE');
  cut(/\bDOB\s*[:\-]?\s*\S+/gi, 'DATE');
  // address cues
  cut(/\b\d{1,5}\s+[A-Z][a-z]+\s+(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Lane|Drive|Drive|Plot|Village)\b/g, 'ADDRESS');
  cut(/\bP\.?\s?O\.?\s+Box\s+\d+\b/gi, 'ADDRESS');
  cut(/\bPlot\s+\d+[A-Za-z]?\b/gi, 'ADDRESS');
  cut(/\b(?:postal|zip|postcode)\s*[:#]?\s*\d{3,5}\b/gi, 'POSTAL');
  // place-after-cue (village/ward/district/town/city)
  cut(/\b(?:lives?\s+in|from|of|at|in)\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})\s+(village|ward|district|town|city)\b/gi, 'PLACE');

  return { text: out, redactions };
}

// ── Record + batch ─────────────────────────────────────────────────────────

function bandAge(age: number): string {
  if (!Number.isFinite(age) || age < 0) return 'unknown';
  if (age >= 90) return '90+';
  const lo = Math.floor(age / 5) * 5;
  return `${lo}-${lo + 4}`;
}

function computeAge(dob: string): number | null {
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  return Math.floor((Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
}

/**
 * THE canonical record de-identifier. Both call sites share this function.
 * Structured identifiers are dropped per IDENTIFIER_KEYS; dates truncate to
 * year; ages band with a 90+ cap; DOB becomes an age band; free text is
 * scrubbed only on explicit opt-in (default: dropped/suspended).
 */
export function deidentifyRecord(
  record: Record<string, any>,
  context: DeidContext,
): Record<string, any> {
  const { accessor, tenantId, salts, freeText = 'drop', exportId, linkage, allowAnonymous } = context ?? ({} as DeidContext);
  if (!accessor || typeof accessor.userId !== 'string' || !accessor.userId || typeof accessor.role !== 'string' || !accessor.role) {
    throw new Error('De-identification requires an accessor { userId, role } — omission does not skip the check.');
  }
  if (!tenantId) {
    throw new Error('De-identification requires a tenantId (per-tenant salt derivation).');
  }
  if (!salts || !salts.pseudoSalt) {
    throw new Error('De-identification requires validated salts (see requireResearchSalts — no defaults).');
  }

  const tenantSalt = deriveTenantSalt(salts.pseudoSalt, tenantId);
  const scope = linkage ? `linked:${linkage.scope}` : `export:${exportId ?? randomBytes(8).toString('hex')}`;
  if (linkage && (!linkage.approvedBy || !linkage.scope || !linkage.purpose)) {
    throw new Error('Cross-export linkage requires approvedBy, scope, and purpose — no silent linkability.');
  }

  const out: Record<string, any> = {};
  let redactions = 0;
  let freeTextSuspended = false;

  for (const [key, value] of Object.entries(record ?? {})) {
    const lower = key.toLowerCase();

    if (IDENTIFIER_KEY_SET.has(lower)) continue;

    if (lower === 'age' || lower === 'age_years') {
      out.age_band = bandAge(Number(value));
      continue;
    }
    if (lower === 'dob' || lower === 'date_of_birth') {
      if (typeof value === 'string' && value) {
        const age = computeAge(value);
        out.age_band = age === null ? 'unknown' : bandAge(age);
      } else {
        out.age_band = 'unknown';
      }
      continue;
    }
    if (FREETEXT_KEYS.has(lower)) {
      if (typeof value === 'string' && value) {
        if (freeText === 'scrub') {
          const known: KnownEntities = {
            names: [record.full_name, record.first_name, record.last_name].filter(Boolean),
            places: [record.city, record.ward, record.district].filter(Boolean),
            phones: [record.phone, record.phone_number, record.mobile].filter(Boolean),
          };
          const r = scrubFreeText(value, known);
          out[key] = r.text;
          redactions += r.redactions;
        } else {
          freeTextSuspended = true;
        }
      }
      continue;
    }
    if (DATE_LIKE.test(key) && typeof value === 'string' && value) {
      const parsed = new Date(value);
      out[key] = isNaN(parsed.getTime()) ? undefined : String(parsed.getUTCFullYear());
      if (out[key] === undefined) delete out[key];
      continue;
    }
    out[key] = value;
  }

  const patientId: string | undefined = (record ?? {}).patient_id ?? (record ?? {}).patientId;
  if (!patientId) {
    if (!allowAnonymous) {
      throw new Error('De-identification requires a patient identifier (or explicit allowAnonymous) — refusing to emit unlinkable rows silently.');
    }
  } else {
    out.pseudo_id = computePseudoId(String(patientId), tenantSalt, scope);
  }
  out.freeTextSuspended = freeTextSuspended || freeText === 'drop';
  out.redactions = redactions;
  return out;
}

/**
 * Batch wrapper with small-cell suppression (fail closed on tiny cohorts).
 */
export function deidentifyBatch(
  records: Record<string, any>[],
  context: DeidContext,
  minRows = 5,
): DeidBatch {
  const rows = records ?? [];
  if (rows.length < minRows) {
    return { records: [], suppressed: true, totalInput: rows.length, minRows, freeTextSuspended: true };
  }
  const out = rows.map((r) => deidentifyRecord(r, context));
  return {
    records: out,
    suppressed: false,
    totalInput: rows.length,
    minRows,
    freeTextSuspended: out.some((r) => r.freeTextSuspended),
  };
}
