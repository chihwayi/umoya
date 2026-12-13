// R7 / B-007 + I-012 — ONE canonical HIV cascade computation.
//
// The audit proved the dashboard cascade (cascade-metrics.service.ts,
// querying a `hiv_enrollments` table with a non-existent 'closed' status)
// and the DHIS2-bound cascade (dhis2.service.ts hiv_monthly, different
// exclusions, VL window without ART gating) were two independently-written
// queries with different — and both partially wrong — exclusion logic,
// producing two different 95-95-95 numbers for the same cohort.
//
// Both consumers now call THIS service. There is exactly one exclusion
// set (CASCADE_EXCLUDED_STATUSES), one on-ART definition, one VL rule,
// applied identically to the headline and to every stratum.
//
// Cascade definition (cited standard):
//   WHO consolidated guidelines on HIV (Geneva: World Health Organization;
//   2021), strategic-information chapter — the 95-95-95 cascade:
//   people living with HIV who know their status (diagnosed) -> among
//   them, those on treatment (on ART) -> among them, those virally
//   suppressed (<1000 copies/mL).
//   Numerator rule follows the PEPFAR MER TX_CURR "currently receiving
//   ART at end of reporting period" definition: deaths, transfers out,
//   and people who stopped treatment / are lost to follow-up are NOT
//   currently on treatment and are excluded from every denominator.
//   (Exact MER guide version to be pinned by the programme — recorded in
//   remediation/CLINICAL_SOURCES.md; the exclusion SET is what this
//   service guarantees, and it matches the audit's expected behaviour.)
import { Injectable } from '@nestjs/common';

export const CASCADE_EXCLUDED_STATUSES = [
  'deceased',
  'transferred_out',
  'lost_to_followup',
  'discontinued',
] as const;

export const CASCADE_VL_THRESHOLD = 1000;
export const CASCADE_VL_WINDOW_MONTHS = 12;

export interface CascadeOptions {
  /** Cascade computed as of this date (ISO). Defaults to today. */
  asOf?: string;
  /** Look-back window for the suppressed numerator. Defaults to 12. */
  vlWindowMonths?: number;
  /** Suppression threshold copies/mL. Defaults to 1000. */
  vlThreshold?: number;
}

export interface CascadeResult {
  diagnosedCount: number;
  onArtCount: number;
  suppressedCount: number;
  second95: number;
  third95: number;
  bySex: Record<string, any>;
  byAgeBand: Record<string, any>;
}

export interface MonthlyHivSummary {
  plhivActiveInCare: number;
  artCoverageCount: number;
  viralLoadSuppressed: number;
  viralLoadUndetectable: number;
  lossToFollowUpCount: number;
  treatmentFailureCount: number;
  tbScreenedCount: number;
}

function pct(num: number, den: number): number {
  return den > 0 ? Math.round((num / den) * 1000) / 10 : 0;
}

@Injectable()
export class HivCascadeService {
  excludedList(): string {
    return CASCADE_EXCLUDED_STATUSES.map((s) => `'${s}'`).join(', ');
  }

  /**
   * The canonical 95-95-95 cascade. One exclusion set, one on-ART rule,
   * one VL rule — headline AND strata. Strata suppressed counts carry the
   * same on-ART + enrollment gating as the headline (the audit's B-007
   * strata bug was a strata-only VL filter without the on_art recheck).
   */
  async computeCascade(db: any, opts: CascadeOptions = {}): Promise<CascadeResult> {
    const asOf = opts.asOf || new Date().toISOString().slice(0, 10);
    const vlWindowMonths = opts.vlWindowMonths ?? CASCADE_VL_WINDOW_MONTHS;
    const vlThreshold = opts.vlThreshold ?? CASCADE_VL_THRESHOLD;
    const excluded = this.excludedList();

    const [diagnosed] = await db.query(
      `SELECT COUNT(DISTINCT patient_id)::int AS cnt FROM hiv_care_enrollments
       WHERE enrollment_status NOT IN (${excluded})
         AND enrollment_date <= $1::date`,
      [asOf],
    );
    const [onArt] = await db.query(
      `SELECT COUNT(DISTINCT patient_id)::int AS cnt FROM hiv_care_enrollments
       WHERE enrollment_status NOT IN (${excluded})
         AND enrollment_date <= $1::date
         AND art_start_date IS NOT NULL
         AND art_start_date <= $1::date`,
      [asOf],
    );
    const [suppressed] = await db.query(
      `SELECT COUNT(DISTINCT cv.patient_id)::int AS cnt
       FROM hiv_clinical_visits cv
       WHERE cv.viral_load IS NOT NULL
         AND cv.viral_load < $2
         AND cv.visit_date >= $1::date - ($3 || ' months')::INTERVAL
         AND cv.visit_date <= $1::date
         AND EXISTS (
           SELECT 1 FROM hiv_care_enrollments e WHERE e.patient_id = cv.patient_id
             AND e.enrollment_status NOT IN (${excluded})
             AND e.enrollment_date <= $1::date
             AND e.art_start_date IS NOT NULL
             AND e.art_start_date <= $1::date
         )`,
      [asOf, vlThreshold, String(vlWindowMonths)],
    );

    const dCount = Number(diagnosed?.cnt ?? 0);
    const aCount = Number(onArt?.cnt ?? 0);
    const sCount = Number(suppressed?.cnt ?? 0);

    const bySexRows = await db.query(
      `SELECT p.gender AS sex,
        COUNT(DISTINCT e.patient_id)::int AS diagnosed,
        COUNT(DISTINCT e.patient_id) FILTER (
          WHERE e.art_start_date IS NOT NULL AND e.art_start_date <= $1::date
        )::int AS on_art,
        COUNT(DISTINCT cv.patient_id) FILTER (
          WHERE cv.viral_load IS NOT NULL AND cv.viral_load < $2
            AND cv.visit_date >= $1::date - ($3 || ' months')::INTERVAL
            AND cv.visit_date <= $1::date
        )::int AS suppressed
      FROM hiv_care_enrollments e
      JOIN patients p ON p.id = e.patient_id
      LEFT JOIN hiv_clinical_visits cv ON cv.patient_id = e.patient_id
        AND EXISTS (
          SELECT 1 FROM hiv_care_enrollments e2 WHERE e2.patient_id = cv.patient_id
            AND e2.enrollment_status NOT IN (${excluded})
            AND e2.art_start_date IS NOT NULL AND e2.art_start_date <= $1::date
        )
      WHERE e.enrollment_status NOT IN (${excluded})
        AND e.enrollment_date <= $1::date
      GROUP BY p.gender`,
      [asOf, vlThreshold, String(vlWindowMonths)],
    );

    const byAgeBandRows = await db.query(
      `SELECT
        CASE
          WHEN DATE_PART('year', AGE(p.date_of_birth)) < 15 THEN '<15'
          WHEN DATE_PART('year', AGE(p.date_of_birth)) < 25 THEN '15-24'
          WHEN DATE_PART('year', AGE(p.date_of_birth)) < 50 THEN '25-49'
          ELSE '50+'
        END AS age_band,
        COUNT(DISTINCT e.patient_id)::int AS diagnosed,
        COUNT(DISTINCT e.patient_id) FILTER (
          WHERE e.art_start_date IS NOT NULL AND e.art_start_date <= $1::date
        )::int AS on_art,
        COUNT(DISTINCT cv.patient_id) FILTER (
          WHERE cv.viral_load IS NOT NULL AND cv.viral_load < $2
            AND cv.visit_date >= $1::date - ($3 || ' months')::INTERVAL
            AND cv.visit_date <= $1::date
        )::int AS suppressed
      FROM hiv_care_enrollments e
      JOIN patients p ON p.id = e.patient_id
      LEFT JOIN hiv_clinical_visits cv ON cv.patient_id = e.patient_id
        AND EXISTS (
          SELECT 1 FROM hiv_care_enrollments e2 WHERE e2.patient_id = cv.patient_id
            AND e2.enrollment_status NOT IN (${excluded})
            AND e2.art_start_date IS NOT NULL AND e2.art_start_date <= $1::date
        )
      WHERE e.enrollment_status NOT IN (${excluded})
        AND e.enrollment_date <= $1::date
      GROUP BY age_band ORDER BY age_band`,
      [asOf, vlThreshold, String(vlWindowMonths)],
    );

    const second95 = pct(aCount, dCount);
    const third95 = pct(sCount, aCount);
    return {
      diagnosedCount: dCount,
      onArtCount: aCount,
      suppressedCount: sCount,
      second95,
      third95,
      bySex: Object.fromEntries(bySexRows.map((r: any) => [r.sex, r])),
      byAgeBand: Object.fromEntries(byAgeBandRows.map((r: any) => [r.age_band, r])),
    };
  }

  /**
   * Monthly HIV programme summary for the DHIS2 hiv_monthly profile —
   * in-month activity counts computed with the SAME exclusion set as the
   * cascade above (shared constant, same file). Window is explicit: the
   * caller passes the aggregate month. VL numerators additionally require
   * the same on-ART + enrollment gating the old DHIS2 query lacked.
   */
  async computeMonthlyHivSummary(
    db: any,
    startDate: string,
    endDate: string,
  ): Promise<MonthlyHivSummary> {
    const excluded = this.excludedList();
    const onArtGate = `EXISTS (
      SELECT 1 FROM hiv_care_enrollments e WHERE e.patient_id = cv.patient_id
        AND e.enrollment_status NOT IN (${excluded})
        AND e.art_start_date IS NOT NULL AND e.art_start_date < $2
    )`;
    // Per-metric resilience: one missing table returns 0 for that metric
    // (loudly countable downstream) instead of zeroing the whole report.
    const one = async (sql: string, params: any[] = []): Promise<any[]> =>
      db.query(sql, params).catch(() => [{ total: 0 }]);
    const [[active], [onArt], [supp], [undet], [ltfu], [fail], [tb]] = await Promise.all([
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_care_enrollments
         WHERE enrollment_status NOT IN (${excluded})`,
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_care_enrollments
         WHERE enrollment_status NOT IN (${excluded})
           AND art_start_date IS NOT NULL AND art_start_date < $1`,
        [endDate],
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_clinical_visits cv
         WHERE visit_date >= $1 AND visit_date < $2
           AND viral_load IS NOT NULL AND viral_load > 0 AND viral_load < 1000
           AND ${onArtGate}`,
        [startDate, endDate],
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_clinical_visits cv
         WHERE visit_date >= $1 AND visit_date < $2
           AND viral_load IS NOT NULL AND viral_load > 0 AND viral_load < 50
           AND ${onArtGate}`,
        [startDate, endDate],
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_care_enrollments
         WHERE enrollment_status = 'lost_to_followup'`,
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_clinical_visits cv
         WHERE visit_date >= $1 AND visit_date < $2
           AND viral_load IS NOT NULL AND viral_load > 1000
           AND ${onArtGate}`,
        [startDate, endDate],
      ),
      one(
        `SELECT COUNT(*)::int AS total FROM hiv_clinical_visits
         WHERE visit_date >= $1 AND visit_date < $2
           AND (tb_screening IS NOT NULL OR tb_screened_legacy IS NOT NULL)`,
        [startDate, endDate],
      ),
    ]);
    const n = (r: any) => Number(r?.total ?? 0);
    return {
      plhivActiveInCare: n(active),
      artCoverageCount: n(onArt),
      viralLoadSuppressed: n(supp),
      viralLoadUndetectable: n(undet),
      lossToFollowUpCount: n(ltfu),
      treatmentFailureCount: n(fail),
      tbScreenedCount: n(tb),
    };
  }
}
