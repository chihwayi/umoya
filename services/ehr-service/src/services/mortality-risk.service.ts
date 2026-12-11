import { Injectable } from '@nestjs/common';

/**
 * R5 / FX-017 (B-005) — unvalidated composite, NOT a mortality predictor.
 *
 * The old implementation defaulted every missing factor to 0 (and age to 50
 * when DOB was missing), so a brand-new patient with zero recorded history
 * scored "low", indistinguishable from a verified-healthy one; its "ICU
 * status" was any medical_records row in 7 days and its severity proxy an
 * ICD-code-first-letter heuristic — neither clinically meaningful.
 *
 * Remediation option (b): this score is explicitly labelled an UNVALIDATED
 * COMPOSITE — NOT FOR TRIAGE. It carries a genuine insufficient-data state
 * with a completeness floor (age known + ≥2 clinical domains), so missing
 * data can never silently resolve to "low". The old 30-day probability
 * number is withdrawn (always null): per the remediation rule, a claim that
 * would need AUROC/calibration/Brier against nameable data does not ship
 * without it — see NEEDS_CLINICAL_REVIEW.md. ICU status reads the real
 * icu_admissions table; the ICD-letter severity proxy is deleted (problem
 * codes are SNOMED_CT by default — grading them by ICD letter was doubly
 * wrong) and replaced by nothing: ungraded comorbidity count only.
 */
export interface MortalityScore {
  band: 'low' | 'moderate' | 'high' | 'unknown';
  /** Raw composite points (NOT a probability, NOT calibrated). */
  score: number;
  /** Withdrawn: no validated calibration exists. Always null. */
  thirtyDayMortalityRisk: null;
  factors: Record<string, string>;
  message: string;
  /** Fixed honesty label, surfaced by every consumer. */
  label: string;
  dataState: 'complete' | 'insufficient';
  missingDomains?: string[];
}

export const MORTALITY_COMPOSITE_LABEL =
  'Unvalidated composite — not for triage. Not a validated mortality prediction.';

@Injectable()
export class MortalityRiskService {
  async scorePatient(tenantDb: any, patientId: string): Promise<MortalityScore> {
    const patients: any[] = await tenantDb
      .query(`SELECT date_of_birth FROM patients WHERE id = $1 LIMIT 1`, [patientId])
      .catch(() => []);
    const dobRaw = patients[0]?.date_of_birth ?? null;
    const dob = dobRaw ? new Date(dobRaw) : null;
    const age =
      dob && !Number.isNaN(dob.getTime())
        ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000))
        : null;

    const news2Rows: any[] = await tenantDb
      .query(
        `SELECT total_score FROM patient_early_warning_scores WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1`,
        [patientId],
      )
      .catch(() => []);
    const problems: any[] = await tenantDb
      .query(`SELECT code, code_system FROM problems WHERE patient_id = $1`, [patientId])
      .catch(() => []);
    const labs: any[] = await tenantDb
      .query(`SELECT test_name, flag FROM lab_results WHERE patient_id = $1`, [patientId])
      .catch(() => []);
    // R5: real ICU table (active admissions), never "any recent visit row".
    const icuRows: any[] = await tenantDb
      .query(
        `SELECT id FROM icu_admissions WHERE patient_id = $1 AND (status IS NULL OR status NOT IN ('discharged', 'completed', 'cancelled')) LIMIT 1`,
        [patientId],
      )
      .catch(() => []);

    // Completeness floor: age is REQUIRED (no age-50 default, ever), plus at
    // least two of the four clinical domains. A patient with nothing recorded
    // can never score "low".
    const missingDomains: string[] = [];
    if (age === null) missingDomains.push('age');
    const hasNews2 = news2Rows.length > 0;
    const hasLabs = labs.length > 0;
    const hasProblems = problems.length > 0;
    const hasIcuSignal = icuRows.length > 0;
    if (!hasNews2) missingDomains.push('observations');
    if (!hasLabs) missingDomains.push('labs');
    if (!hasProblems && !hasIcuSignal) missingDomains.push('recorded-history');
    const clinicalDomains = [hasNews2, hasLabs, hasProblems || hasIcuSignal].filter(Boolean).length;

    if (age === null || clinicalDomains < 2) {
      return {
        band: 'unknown',
        score: 0,
        thirtyDayMortalityRisk: null,
        factors: { dataState: 'insufficient' },
        message:
          'Insufficient data to assess. ' +
          (age === null ? 'Age unknown. ' : '') +
          `Missing: ${missingDomains.join(', ')}. ` +
          'No score is reported rather than a default "low" — record observations, labs, or history first.',
        label: MORTALITY_COMPOSITE_LABEL,
        dataState: 'insufficient',
        missingDomains,
      };
    }

    // Composite below: uncalibrated points for workload signalling ONLY.
    let score = 0;
    const factors: Record<string, string> = {};
    if (age >= 75) {
      score += 15;
      factors.age = 'very old (>75)';
    } else if (age >= 65) {
      score += 10;
      factors.age = 'older (65-75)';
    } else if (age >= 50) {
      score += 5;
      factors.age = 'middle-aged (50-64)';
    } else {
      factors.age = 'younger (<50)';
    }
    const news2Score = Number(news2Rows[0]?.total_score ?? 0);
    if (news2Score >= 7) {
      score += 30;
      factors.news2 = `NEWS2 critical (${news2Score})`;
    } else if (news2Score >= 5) {
      score += 20;
      factors.news2 = `NEWS2 concerning (${news2Score})`;
    } else if (news2Score >= 3) {
      score += 10;
      factors.news2 = `NEWS2 elevated (${news2Score})`;
    } else {
      factors.news2 = `NEWS2 normal (${news2Score})`;
    }
    if (problems.length > 0) {
      score += Math.min(problems.length * 2, 16);
      factors.comorbidity = `${problems.length} recorded problem(s)`;
    }
    if (labs.some((l: any) => ['HH', 'LL', 'H', 'L', 'critical'].includes(String(l.flag)))) {
      score += 15;
      factors.criticalLabs = 'critical lab flag present';
    }
    if (hasIcuSignal) {
      score += 25;
      factors.icuStatus = 'Active ICU admission';
    } else {
      factors.icuStatus = 'No active ICU admission recorded';
    }

    const band = score > 50 ? 'high' : score >= 25 ? 'moderate' : 'low';
    return {
      band,
      score,
      thirtyDayMortalityRisk: null,
      factors,
      message: `Unvalidated composite ${score} (${band}). ${MORTALITY_COMPOSITE_LABEL} No 30-day probability is reported — no validated calibration exists for this score.`,
      label: MORTALITY_COMPOSITE_LABEL,
      dataState: 'complete',
    };
  }

  /**
   * Nightly sweep (cron-mortality). Scores every patient and persists ONLY
   * dataState-complete composites to mortality_risk_scores (with data_state
   * recorded). Insufficient-data patients are SKIPPED — never persisted as
   * "low". Stale complete rows are left untouched by design (a previously
   * complete assessment remains the latest known view; deletion of source
   * data is an explicit clinical event, not a nightly side effect).
   */
  async runDailySweep(tenantDb: any): Promise<{ scored: number; skipped: number }> {
    const patients: any[] = await tenantDb
      .query(`SELECT id FROM patients`)
      .catch(() => []);
    let scored = 0;
    let skipped = 0;
    for (const row of patients) {
      try {
        const result = await this.scorePatient(tenantDb, row.id);
        if (result.dataState !== 'complete') {
          skipped += 1;
          continue;
        }
        await tenantDb.query(
          `INSERT INTO mortality_risk_scores (patient_id, score, band, factors, data_state, scored_by)
           VALUES ($1, $2, $3, $4, 'complete', 'cron')`,
          [row.id, result.score, result.band, JSON.stringify(result.factors)],
        );
        scored += 1;
      } catch {
        skipped += 1;
      }
    }
    return { scored, skipped };
  }
}
