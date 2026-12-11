// R5 / FX-017 RED — mortality badge honesty.
//
// Audit B-005: every factor defaults to 0 (age defaults to 50 when DOB is
// missing), so a no-data patient scores "low", indistinguishable from a
// verified-healthy one. "ICU status" is any medical_records row; severity is
// an ICD-first-letter heuristic. Chosen remediation: option (b) —
// relabel to "unvalidated composite — not for triage", add a genuine
// insufficient-data state with a completeness floor, fix ICU to the real
// icu_admissions table, and drop the ICD-letter severity proxy.
import { MortalityRiskService } from './mortality-risk.service';

function svcWith(rows: Record<string, any[]>) {
  const svc = new MortalityRiskService();
  const tenantDb = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM patients')) return rows.patients ?? [];
      if (sql.includes('patient_early_warning_scores')) return rows.news2 ?? [];
      if (sql.includes('FROM problems')) return rows.problems ?? [];
      if (sql.includes('FROM lab_results')) return rows.labs ?? [];
      if (sql.includes('FROM icu_admissions')) return rows.icu ?? [];
      if (sql.includes('FROM hiv_clinical_visits')) return rows.visits ?? [];
      if (sql.includes('FROM ncd_complication_summary')) return rows.ncd ?? [];
      return [];
    }),
  } as any;
  return { svc, tenantDb };
}

describe('R5 FX-017 insufficient-data state (red)', () => {
  test('no-vitals/no-labs/no-history patient returns insufficient-data, never low', async () => {
    const { svc, tenantDb } = svcWith({ patients: [{ date_of_birth: null }] });
    const result = await svc.scorePatient(tenantDb, 'p-new');
    expect(result.dataState).toBe('insufficient');
    expect(result.band).not.toBe('low');
    expect(result.thirtyDayMortalityRisk).toBeNull();
  });

  test('missing age alone forces insufficient-data (no age-50 default)', async () => {
    const { svc, tenantDb } = svcWith({
      patients: [{ date_of_birth: null }],
      news2: [{ total_score: 7 }],
      problems: [{ code: 'E11', codeSystem: 'ICD-10' }],
    });
    const result = await svc.scorePatient(tenantDb, 'p-noage');
    expect(result.dataState).toBe('insufficient');
  });

  test('complete-enough data returns a composite explicitly labelled unvalidated', async () => {
    const { svc, tenantDb } = svcWith({
      patients: [{ date_of_birth: '1950-01-01' }],
      news2: [{ total_score: 9 }],
      problems: [{ code: 'I21', codeSystem: 'ICD-10' }, { code: 'E11', codeSystem: 'SNOMED_CT' }],
      labs: [{ test_name: 'creatinine', flag: 'HH' }],
      icu: [],
      visits: [],
      ncd: [],
    });
    const result = await svc.scorePatient(tenantDb, 'p-full');
    expect(result.dataState).toBe('complete');
    expect(result.label).toMatch(/unvalidated/i);
    expect(result.message).toMatch(/not for triage/i);
  });
});

describe('R5 FX-017 proxy fixes (red)', () => {
  test('ICU factor reads icu_admissions, not any medical_records row', async () => {
    const { svc, tenantDb } = svcWith({
      patients: [{ date_of_birth: '1950-01-01' }],
      news2: [{ total_score: 1 }],
      problems: [],
      labs: [],
      icu: [{ status: 'active' }],
      visits: [],
      ncd: [],
    });
    const result = await svc.scorePatient(tenantDb, 'p-icu');
    const queries = (tenantDb.query as jest.Mock).mock.calls.map((c: any[]) => c[0]);
    expect(queries.some((q: string) => q.includes('icu_admissions'))).toBe(true);
    expect(queries.some((q: string) => q.includes('medical_records'))).toBe(false);
    expect(result.factors.icuStatus).toContain('ICU');
  });

  test('severity proxy is gone: no ICD-first-letter grading in factors', async () => {
    const { svc, tenantDb } = svcWith({
      patients: [{ date_of_birth: '1950-01-01' }],
      news2: [{ total_score: 1 }],
      problems: [{ code: 'C50', codeSystem: 'ICD-10' }],
      labs: [],
      icu: [],
      visits: [],
      ncd: [],
    });
    const result = await svc.scorePatient(tenantDb, 'p-sev');
    expect(JSON.stringify(result)).not.toMatch(/severity.*high|critical diagnosis/i);
  });
});
