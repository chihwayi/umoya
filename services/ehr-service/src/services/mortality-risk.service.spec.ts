// R5 STALE-SPEC REWRITE (own sprint): FX-017 replaced the scorePatient
// contract outright (insufficient-data state, unvalidated-composite label,
// withdrawn probability, real ICU table, no ICD-letter proxy). The old
// expectations encoded B-005's bugs (false "low" on no data, "critical"
// band, alert broadcasting). Intent preserved where valid: real signals in
// complete data still elevate the band.
import { MortalityRiskService } from './mortality-risk.service';

function makeDb(rows: Record<string, any[]> = {}) {
  return {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM patients')) return rows.patients ?? [{ date_of_birth: '1950-01-01' }];
      if (sql.includes('patient_early_warning_scores')) return rows.news2 ?? [{ total_score: 0 }];
      if (sql.includes('FROM problems')) return rows.problems ?? [];
      if (sql.includes('FROM lab_results')) return rows.labs ?? [];
      if (sql.includes('FROM icu_admissions')) return rows.icu ?? [];
      return [];
    }),
  } as any;
}

describe('MortalityRiskService (R5 contract)', () => {
  it('elevates the band for an older patient with concerning signals', async () => {
    const svc = new MortalityRiskService();
    const result = await svc.scorePatient(
      makeDb({ news2: [{ total_score: 8 }], problems: [{ code: 'E11' }, { code: 'I10' }], labs: [{ flag: 'H' }] }),
      'p1',
    );
    expect(result.dataState).toBe('complete');
    expect(['moderate', 'high']).toContain(result.band);
    expect(result.label).toMatch(/unvalidated/i);
    expect(result.thirtyDayMortalityRisk).toBeNull();
  });

  it('scores high for an ICU patient with critical NEWS2', async () => {
    const svc = new MortalityRiskService();
    const result = await svc.scorePatient(
      makeDb({ news2: [{ total_score: 10 }], labs: [{ flag: 'HH' }], icu: [{ id: 'icu-1' }] }),
      'p1',
    );
    expect(result.band).toBe('high');
    expect(result.factors.icuStatus).toContain('ICU');
  });

  it('returns unknown/insufficient for a patient with no recorded data', async () => {
    const svc = new MortalityRiskService();
    const result = await svc.scorePatient(makeDb({ patients: [{ date_of_birth: null }] }), 'p-new');
    expect(result.dataState).toBe('insufficient');
    expect(result.band).toBe('unknown');
    expect(result.thirtyDayMortalityRisk).toBeNull();
  });
});
