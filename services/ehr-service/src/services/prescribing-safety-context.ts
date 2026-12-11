// R4 / FX-013 + FX-014 — context loader for the prescribing-safety gate.
//
// Reads the gate's inputs from the CANONICAL stores:
// - current medications: active rows in `prescriptions`
// - allergies: the `allergies` table — the SAME store BCMA reads (R3), never
//   a parallel list (patient free-text column is consulted only to detect
//   potentially-unrecorded history, never as the source of truth).
//
// Fail-closed semantics (remediation prompt §0.5):
// - allergies unreadable (table missing, query error) → `allergies: null`
//   (status UNKNOWN → the gate demands an explicit prescriber prompt, never
//   a silent pass — E2E-007).
// - zero allergy rows → UNKNOWN as well, unless an explicit "no known
//   allergies" record exists. An empty table is not evidence of no allergy.
// - current-medication query failure → THROW (we cannot verify clear).
// SQL shapes intentionally match the legacy CDSS queries in
// prescription.service.ts so existing call sites keep working.

import type { DataSource } from 'typeorm';
import type { AllergyInput } from './prescribing-safety';

export interface SafetyContext {
  currentMedications: string[];
  /** null = unknown status (explicit prompt required). */
  allergies: AllergyInput[] | null;
}

const NKA_RE = /^\s*(no known allerg|nka|none known|nkda)\b/i;

export async function loadPrescribingSafetyContext(
  tenantDb: DataSource,
  patientId: string,
): Promise<SafetyContext> {
  let currentMedications: string[];
  try {
    const rows = await tenantDb.query(
      `SELECT medication_name FROM prescriptions WHERE patient_id = $1 AND status = 'active'`,
      [patientId],
    );
    currentMedications = (rows ?? [])
      .map((m: any) => m?.medication_name)
      .filter((n: any) => typeof n === 'string' && n.trim().length > 0);
  } catch (e: any) {
    throw new Error(
      `PRESCRIBING_SAFETY validation: cannot verify current medications (query failed) — refusing to prescribe unverified: ${e?.message ?? e}`,
    );
  }

  let allergies: AllergyInput[] | null;
  try {
    const rows = await tenantDb.query(
      `SELECT allergen, severity, reaction FROM allergies WHERE patient_id = $1 AND (clinical_status IS NULL OR clinical_status NOT IN ('resolved', 'inactive', 'entered-in-error'))`,
      [patientId],
    );
    if (!rows || rows.length === 0) {
      allergies = null; // unknown — explicit prompt required (FX-014)
    } else if (rows.every((r: any) => typeof r?.allergen === 'string' && NKA_RE.test(r.allergen))) {
      allergies = []; // explicitly documented "no known allergies"
    } else {
      allergies = rows
        .filter((r: any) => typeof r?.allergen === 'string' && r.allergen.trim() && !NKA_RE.test(r.allergen))
        .map((r: any) => ({
          allergen: String(r.allergen),
          severity: r.severity ?? null,
          reaction: r.reaction ?? null,
        }));
    }
  } catch (e: any) {
    allergies = null; // unreadable store = unknown, never "clear"
  }

  return { currentMedications, allergies };
}
