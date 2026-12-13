import { Injectable } from '@nestjs/common';
import { HivCascadeService, type CascadeResult } from './hiv-cascade.service';

@Injectable()
export class CascadeMetricsService {
  // R7 / B-007 + I-012: this service no longer computes anything itself.
  // The old implementation queried a `hiv_enrollments` table (the real
  // table is `hiv_care_enrollments`) with a non-existent 'closed' status
  // and strata VL filters without the on_art recheck. It now delegates to
  // the single canonical HivCascadeService — the same service the DHIS2
  // push consumes — so the dashboard and the national report cannot
  // diverge again.
  private readonly canonical = new HivCascadeService();

  async computeCascade(db: any): Promise<CascadeResult> {
    return this.canonical.computeCascade(db, {});
  }

  async saveSnapshot(cascade: any, periodLabel: string, db: any): Promise<void> {
    await db.query(
      `INSERT INTO cascade_snapshots
         (snapshot_date, period_label, diagnosed_count, on_art_count, suppressed_count,
          second_95, third_95, by_sex, by_age_band)
       VALUES (CURRENT_DATE, $1, $2, $3, $4, $5, $6, $7, $8)`,
      [periodLabel, cascade.diagnosedCount, cascade.onArtCount, cascade.suppressedCount,
       cascade.second95, cascade.third95, JSON.stringify(cascade.bySex), JSON.stringify(cascade.byAgeBand)],
    );
  }

  async getSnapshots(db: any): Promise<any[]> {
    return db.query(`SELECT * FROM cascade_snapshots ORDER BY snapshot_date DESC LIMIT 12`);
  }
}
