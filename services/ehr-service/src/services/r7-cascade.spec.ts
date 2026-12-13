// R7 / B-007 + I-012 RED — one canonical cascade computation.
//
// Audit reproductions pinned here (sprintB_cascade): a 12-patient edge
// cohort (deaths/LTFU/discontinued/transferred + one non-on-ART VL)
// produced diagnosed=10 onART=9 suppressed=3 on the headline but
// suppressed=4 in the strata (strata VL filter without on_art recheck),
// while the DHIS2-bound query used yet another exclusion set.
//
// Fixed behaviour: headline == strata == DHIS2 (same service, same
// exclusions, same on-ART gating), deaths/LTFU/discontinued/transferred
// excluded from every denominator.
import {
  HivCascadeService,
  CASCADE_EXCLUDED_STATUSES,
} from './hiv-cascade.service';

function mockDb() {
  const seen: string[] = [];
  const db = {
    seen,
    query: jest.fn(async (sql: string) => {
      seen.push(sql.replace(/\s+/g, ' '));
      const s = sql.replace(/\s+/g, ' ');
      // Strata first (their SQL also contains the headline fragments).
      if (s.includes('GROUP BY p.gender')) {
        return [
          { sex: 'female', diagnosed: '6', on_art: '5', suppressed: '2' },
          { sex: 'male', diagnosed: '4', on_art: '4', suppressed: '1' },
        ];
      }
      if (s.includes('GROUP BY age_band')) {
        return [{ age_band: '25-49', diagnosed: '10', on_art: '9', suppressed: '3' }];
      }
      // Headline counts: the audit's hand-verified edge cohort.
      if (s.includes('COUNT(DISTINCT patient_id)') && !s.includes('FILTER')) {
        if (s.includes('art_start_date IS NOT NULL')) return [{ cnt: '9' }];
        return [{ cnt: '10' }];
      }
      if (s.includes('COUNT(DISTINCT cv.patient_id)')) return [{ cnt: '3' }];
      return [{ total: 0 }];
    }),
  };
  return db;
}

describe('R7 canonical cascade (B-007/I-012)', () => {
  it('excludes deaths/LTFU/discontinued/transferred from every denominator', async () => {
    const svc = new HivCascadeService();
    await svc.computeCascade(mockDb() as any, { asOf: '2026-12-01' });
    const db = mockDb() as any;
    await svc.computeCascade(db, { asOf: '2026-12-01' });
    for (const status of CASCADE_EXCLUDED_STATUSES) {
      const hits = db.seen.filter((q: string) => q.includes(status));
      // diagnosed, onART, suppressed, and both strata queries gate on it.
      expect(hits.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('produces the hand-verified edge-cohort counts (10/9/3, 90.0/33.3)', async () => {
    const svc = new HivCascadeService();
    const res = await svc.computeCascade(mockDb() as any, { asOf: '2026-12-01' });
    expect(res.diagnosedCount).toBe(10);
    expect(res.onArtCount).toBe(9);
    expect(res.suppressedCount).toBe(3);
    expect(res.second95).toBe(90);
    expect(res.third95).toBe(33.3);
  });

  it('gates strata suppressed identically to the headline (no strata-only inflation)', async () => {
    const svc = new HivCascadeService();
    const db = mockDb() as any;
    const res = await svc.computeCascade(db, { asOf: '2026-12-01' });
    const strataSupp =
      Object.values(res.bySex).reduce((n: number, r: any) => n + Number(r.suppressed), 0);
    expect(strataSupp).toBe(res.suppressedCount);
    // The strata SQL must carry the on-ART enrollment recheck.
    const strataSql = db.seen.filter((q: string) => q.includes('GROUP BY'));
    for (const q of strataSql) {
      expect(q).toContain('art_start_date IS NOT NULL');
      for (const status of CASCADE_EXCLUDED_STATUSES) expect(q).toContain(status);
    }
  });

  it('reads the real hiv_care_enrollments table (not the phantom hiv_enrollments)', async () => {
    const svc = new HivCascadeService();
    const db = mockDb() as any;
    await svc.computeCascade(db, { asOf: '2026-12-01' });
    expect(db.seen.some((q: string) => q.includes('hiv_care_enrollments'))).toBe(true);
    expect(db.seen.some((q: string) => /from hiv_enrollments[\s]/.test(q))).toBe(false);
  });

  it('monthly DHIS2 summary shares the same exclusion set', async () => {
    const svc = new HivCascadeService();
    const db = mockDb() as any;
    await svc.computeMonthlyHivSummary(db, '2026-11-01', '2026-12-01');
    for (const status of CASCADE_EXCLUDED_STATUSES) {
      expect(db.seen.some((q: string) => q.includes(status))).toBe(true);
    }
    // Monthly VL numerators require on-ART gating (the old DHIS2 query lacked it).
    const vlQueries = db.seen.filter(
      (q: string) => q.includes('viral_load') && q.includes('hiv_clinical_visits'),
    );
    expect(vlQueries.length).toBeGreaterThan(0);
    for (const q of vlQueries) expect(q).toContain('art_start_date IS NOT NULL');
  });
});
