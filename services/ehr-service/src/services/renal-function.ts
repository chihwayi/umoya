// R5 / FX-015 — THE single EHR-side renal mechanism.
//
// One creatinine-unit-canonicalization point, one eGFR function pair
// (CKD-EPI 2021 adult + Schwartz paediatric). Every EHR-side boundary that
// forwards creatinine (nephrology.renalDrugDosing, pediatrics.pediatricDosing,
// getDosingRecommendation, CKD staging/record ingestion) funnels through
// here — never a per-route conversion. Equations mirror the Python CDSS
// calculator (services/cdss-service/dosing_calculator.py); the reference
// vectors in r5-renal-egfr.spec.ts are identical to that suite's
// (cross-validated parity).
//
// Sources (see also remediation/CLINICAL_SOURCES.md):
// - Unit factor: 1 mg/dL == 88.4 umol/L by definition (MW creatinine 113.12).
// - Cockcroft-Gault units: Cockcroft & Gault, J Clin Pharmacol 1976
//   (requires SCr in mg/dL — the B-002 trap).
// - CKD-EPI 2021 (race-free): Inker LA et al., N Engl J Med 2021;385:1737-49.
//   eGFR = 142 × min(SCr/κ,1)^α × max(SCr/κ,1)^-1.200 × 0.9938^age
//   × 1.012 [female]; κ = 0.7 (F)/0.9 (M); α = -0.241 (F)/-0.302 (M).
// - Schwartz bedside (IDMS-traceable): Schwartz GJ, Work DF,
//   J Am Soc Nephrol 2009: eGFR = 0.413 × height(cm) / SCr(mg/dL).
//   Validated ~1-17 y; NOT validated in neonates/low-birth-weight infants.

export const CREATININE_UMOL_PER_MGDL = 88.4;

/** Physiological plausibility windows (operational gates, not clinical limits). */
export const MIN_SCR_MGDL = 0.1;
export const MAX_SCR_MGDL = 30.0;
export const MAX_WEIGHT_KG = 300;
export const MAX_AGE_YEARS = 120;

export interface CanonicalCreatinine {
  mgdl: number;
  umol: number;
  /** The unit the value arrived in (echoed for audit). */
  sourceUnit: string;
}

function normaliseUnit(unit: string | null | undefined): 'mgdl' | 'umol' {
  const u = (unit ?? '').trim().toLowerCase().replace('µ', 'u').replace('μ', 'u');
  if (u === 'mg/dl' || u === 'mgdl' || u === 'mg') return 'mgdl';
  if (u === 'umol/l' || u === 'umol' || u === 'micromol/l') return 'umol';
  throw new Error(
    `Renal function: unknown creatinine unit ${JSON.stringify(unit)} — use "mg/dL" or "umol/L" (R5 FX-015: units must be explicit)`,
  );
}

/**
 * Canonicalize a creatinine value to both units, rejecting garbage.
 * A bare value is assumed mg/dL ONLY if inside the physiological mg/dL
 * window — 88.4 arriving unitless (the B-002 repro) throws, never computes
 * a dialysis-range CrCl for a normal patient.
 */
export function canonicaliseCreatinine(
  value: number | string | null | undefined,
  unit?: string | null,
): CanonicalCreatinine {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    throw new Error('Renal function: serum creatinine is required (with unit)');
  }
  const v = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(v) || v <= 0) {
    throw new Error(`Renal function: serum creatinine must be a positive number, got ${JSON.stringify(value)}`);
  }
  let mgdl: number;
  let sourceUnit: string;
  if (unit === undefined || unit === null || !String(unit).trim()) {
    // Unitless: accept ONLY if unambiguous — inside the mg/dL window AND
    // outside any plausible umol/L reading. 88.4 fails both readings
    // (absurd as mg/dL, normal as umol/L) → reject, demand a unit.
    const asMgdlPlausible = v >= MIN_SCR_MGDL && v <= MAX_SCR_MGDL;
    const asUmolPlausible = v >= 9 && v <= MAX_SCR_MGDL * CREATININE_UMOL_PER_MGDL;
    if (asMgdlPlausible && !asUmolPlausible) {
      mgdl = v;
      sourceUnit = 'mg/dL (assumed — caller must send explicit units)';
    } else {
      throw new Error(
        `Renal function: creatinine ${v} without a unit is ambiguous (plausible as ` +
          `${asMgdlPlausible ? 'mg/dL' : 'nothing'}${asUmolPlausible ? ' and as umol/L' : ''}) — resubmit with an explicit unit`,
      );
    }
  } else {
    const kind = normaliseUnit(unit);
    mgdl = kind === 'mgdl' ? v : v / CREATININE_UMOL_PER_MGDL;
    sourceUnit = unit.trim();
  }
  if (!(mgdl >= MIN_SCR_MGDL && mgdl <= MAX_SCR_MGDL)) {
    throw new Error(
      `Renal function: creatinine ${mgdl.toFixed(2)} mg/dL outside plausible window [${MIN_SCR_MGDL}, ${MAX_SCR_MGDL}] — check units/transcription`,
    );
  }
  return { mgdl, umol: mgdl * CREATININE_UMOL_PER_MGDL, sourceUnit };
}

/** Reject non-physiological age/weight (R5 FX-015 B-004). Throws, never scales. */
export function validateDosingInputs(age?: number | null, weightKg?: number | null): void {
  if (age !== undefined && age !== null) {
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE_YEARS) {
      throw new Error(`Renal function: age ${JSON.stringify(age)} outside plausible window [0, ${MAX_AGE_YEARS}] years`);
    }
  }
  if (weightKg !== undefined && weightKg !== null) {
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > MAX_WEIGHT_KG) {
      throw new Error(
        `Renal function: weight ${JSON.stringify(weightKg)} kg outside plausible window (0, ${MAX_WEIGHT_KG}] — verify before dosing`,
      );
    }
  }
}

/**
 * CKD-EPI 2021 race-free eGFR (adults ≥18 y). Returns mL/min/1.73m².
 * Throws on child ages — use schwartzEgfr (B-013 validity boundary).
 */
export function ckdEpi2021(
  age: number,
  gender: string | null | undefined,
  serumCreatinine: number | string,
  unit?: string | null,
): number {
  validateDosingInputs(age, null);
  if (age < 18) {
    throw new Error('Renal function: CKD-EPI 2021 is validated in adults (≥18 y) — use Schwartz eGFR for children');
  }
  const { mgdl } = canonicaliseCreatinine(serumCreatinine, unit);
  const f = /^(female|f)$/i.test(String(gender ?? '').trim());
  const kappa = f ? 0.7 : 0.9;
  const alpha = f ? -0.241 : -0.302;
  const ratio = mgdl / kappa;
  const egfr =
    142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, age) * (f ? 1.012 : 1);
  return Math.round(egfr * 10) / 10;
}

/**
 * Bedside Schwartz eGFR for children (height in cm, SCr with unit).
 * NOT validated in neonates <1 y — callers must surface specialist review.
 */
export function schwartzEgfr(
  heightCm: number | string | null | undefined,
  serumCreatinine: number | string,
  unit?: string | null,
): number {
  const h = typeof heightCm === 'string' ? Number(heightCm) : heightCm;
  if (h === null || h === undefined || !Number.isFinite(h as number) || (h as number) <= 0) {
    throw new Error(`Renal function: height must be positive cm, got ${JSON.stringify(heightCm)}`);
  }
  const { mgdl } = canonicaliseCreatinine(serumCreatinine, unit);
  return Math.round(((0.413 * (h as number)) / mgdl) * 10) / 10;
}
