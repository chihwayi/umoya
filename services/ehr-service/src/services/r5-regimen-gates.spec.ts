// R5 / FX-015 (B-009) RED — recommend-regimen is server-computed and gated.
//
// The audit: the endpoint accepted a client-supplied resistanceAssessment,
// defaulted creatinine to 1.0, and skipped the EAC/precheck gates — a switch
// recommendation obtainable with crafted JSON and no renal data.
import { HivService } from './hiv.service';

const ENROLLMENT = [{ id: 'enr-1', patient_id: 'p-1', art_start_date: '2024-06-01', current_regimen: 'TDF+3TC+DTG' }];

function dbFor(scenario: {
  visit?: any;
  vls?: any[];
  eacSessions?: any[];
  eacActive?: any[];
  eacCompleted?: any[];
  tbMeds?: any[];
}) {
  return {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM hiv_care_enrollments')) return ENROLLMENT;
      if (sql.includes('SELECT creatinine_unit')) return [{ creatinine_unit: 'umol/L' }];
      if (sql.includes('pregnancy_lactating_status')) {
        return scenario.visit === undefined
          ? [{ pregnancy_lactating_status: 'N', tb_treatment_started: false, creatinine_result: 88.4, creatinine_unit: 'umol/L', alt_result: 20, visit_date: '2026-06-01' }]
          : scenario.visit === null ? [] : [scenario.visit];
      }
      if (sql.includes('FROM hiv_eac_sessions') && sql.includes("'Active'")) return scenario.eacActive ?? [];
      if (sql.includes('eac_program_status = \'Completed\'')) return scenario.eacCompleted ?? [];
      if (sql.includes('FROM hiv_eac_sessions') && sql.includes('COUNT')) return [{ count: String((scenario.eacSessions ?? []).length) }];
      if (sql.includes('FROM hiv_eac_sessions')) return scenario.eacSessions ?? [];
      if (sql.includes('FROM hiv_clinical_visits') && sql.includes('viral_load')) {
        return scenario.vls ?? [
          { viral_load: '7000', viral_load_test_date: '2026-06-01', visit_date: '2026-06-01', arv_status: '3' },
          { viral_load: '6500', viral_load_test_date: '2026-02-01', visit_date: '2026-02-01', arv_status: '3' },
        ];
      }
      if (sql.includes('FROM prescriptions')) return scenario.tbMeds ?? [];
      if (sql.includes('FROM patients')) return [{ date_of_birth: '1990-01-01', gender: 'female' }];
      return [];
    }),
  } as any;
}

function service() {
  const monitoring = { calculateNextViralLoadDate: () => new Date('2026-09-01') } as any;
  return new HivService({} as any, monitoring, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any);
}

describe('R5 FX-015 recommend-regimen gates (red)', () => {
  test('missing creatinine is required-data, never defaulted to 1.0', async () => {
    const svc = service();
    const result = await svc.recommendRegimenForPatient(
      'p-1',
      dbFor({ visit: { pregnancy_lactating_status: 'N', tb_treatment_started: false, creatinine_result: null, creatinine_unit: null, alt_result: 20, visit_date: '2026-06-01' } }),
    );
    expect(result.status).toBe('insufficient-data');
    expect(result.requiredData).toContain('creatinine_result');
    expect(result).not.toHaveProperty('recommendation');
  });

  test('missing pregnancy status is required-data, not assumed', async () => {
    const svc = service();
    const result = await svc.recommendRegimenForPatient(
      'p-1',
      dbFor({ visit: { pregnancy_lactating_status: null, tb_treatment_started: false, creatinine_result: 88.4, creatinine_unit: 'umol/L', alt_result: 20, visit_date: '2026-06-01' } }),
    );
    expect(result.status).toBe('insufficient-data');
    expect(result.requiredData).toContain('pregnancy_status');
  });

  test('unsuppressed VL without completed EAC returns EAC-required, no switch', async () => {
    const svc = service();
    const result = await svc.recommendRegimenForPatient('p-1', dbFor({}));
    expect(result.status).toBe('eac-required');
    expect(result).not.toHaveProperty('recommendation');
  });

  test('server computes the assessment — crafted client low-risk never consulted', async () => {
    const svc = service();
    const result = await svc.recommendRegimenForPatient(
      'p-1',
      dbFor({
        eacCompleted: [{ eac_completion_date: '2026-05-01' }],
        vls: [
          { viral_load: '7000', viral_load_test_date: '2026-06-01', visit_date: '2026-06-01', arv_status: '3' },
        ],
      }),
    );
    // DB shows DTG 30mo failure at VL 7000 (audit B-008 shape): assessment must reflect failure.
    expect(result.status).toBe('ready');
    expect(result.assessment.overallRisk).not.toBe('low');
  });
});
