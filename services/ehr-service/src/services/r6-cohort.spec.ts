/**
 * R6 / FX-020 (RES-004) red→green: the real cohort builder.
 * R1 suspended runCohort/runSavedCohort with a 503 pointing at this sprint;
 * this spec defines the replacement: role-gated execution through R2's
 * PatientAccessService, with rows returned ONLY through the canonical
 * de-identification mechanism (never identified).
 *
 * Red: runCohort ignores roles and returns identified rows.
 */
import { randomBytes } from 'crypto';
import { CohortBuilderService } from './cohort-builder.service';
import { PatientAccessService } from './patient-access.service';

const RESEARCHER = { userId: 'u-research', role: 'researcher' };
const TENANT = 'tenant-r6';

function salts() {
  process.env.RESEARCH_PSEUDO_ID_SALT = randomBytes(32).toString('hex');
  process.env.RESEARCH_DATE_SHIFT_SALT = randomBytes(32).toString('hex');
}

// Fake db: answers the access-layer users lookup and the cohort SELECT with
// IDENTIFIED rows (proving de-identification happens in the builder, not the db).
function fakeDb(userRole: string, rows: any[]) {
  const seen: string[] = [];
  return {
    seen,
    async query(sql: string, _params: any[]) {
      seen.push(sql);
      if (/FROM users/i.test(sql)) return [{ id: 'u1', role: userRole, facility_id: null }];
      return rows;
    },
  };
}

const IDENTIFIED_ROWS = () => [
  { patient_id: 'p1', full_name: 'Anna Phiri', date_of_birth: '1990-04-12', age: 36, sex: 'F', district: 'Lilongwe', art_status: 'on_art', art_start_date: '2020-03-01', current_regimen: 'TLD', clinical_notes: 'Patient Anna Phiri +265 991 234 567' },
  { patient_id: 'p2', full_name: 'Blessing Banda', date_of_birth: '1985-09-30', age: 41, sex: 'M', district: 'Blantyre', art_status: 'on_art', art_start_date: '2019-07-15', current_regimen: 'TLD', clinical_notes: 'routine visit' },
  { patient_id: 'p3', full_name: 'Chisomo Daka', date_of_birth: '1992-01-05', age: 34, sex: 'F', district: 'Mzuzu', art_status: 'on_art', art_start_date: '2021-11-20', current_regimen: 'TLD', clinical_notes: 'routine visit' },
  { patient_id: 'p4', full_name: 'Dalitso Moyo', date_of_birth: '1988-06-18', age: 38, sex: 'M', district: 'Zomba', art_status: 'on_art', art_start_date: '2018-02-11', current_regimen: 'TLD', clinical_notes: 'routine visit' },
  { patient_id: 'p5', full_name: 'Esnart Tembo', date_of_birth: '1995-12-02', age: 31, sex: 'F', district: 'Kasungu', art_status: 'on_art', art_start_date: '2022-05-09', current_regimen: 'TLD', clinical_notes: 'routine visit' },
  { patient_id: 'p6', full_name: 'Fiskani Nyirenda', date_of_birth: '1991-08-25', age: 35, sex: 'M', district: 'Karonga', art_status: 'on_art', art_start_date: '2020-09-14', current_regimen: 'TLD', clinical_notes: 'routine visit' },
];

const svc = () => new CohortBuilderService(new PatientAccessService());

describe('R6 RES-004 real cohort builder (red→green)', () => {
  beforeEach(() => {
    salts();
  });

  it('researcher run returns de-identified rows only (no names, no DOB, pseudo-IDs)', async () => {
    const db: any = fakeDb('researcher', IDENTIFIED_ROWS());
    const res = await svc().runCohort(
      { conditions: [], logic: 'AND' },
      db,
      { accessor: RESEARCHER, tenantId: TENANT },
    );
    expect(res.count).toBe(6);
    for (const row of res.patients) {
      expect(row.full_name).toBeUndefined();
      expect(row.first_name).toBeUndefined();
      expect(row.date_of_birth).toBeUndefined();
      expect(row.age).toBeUndefined();
      expect(row.clinical_notes).toBeUndefined();
      expect(row.pseudo_id).toMatch(/^[0-9a-f]{16}$/);
      expect(row.age_band).toBeDefined();
    }
    expect(res.patients[0].art_start_date).toBe('2020');
  });

  it('non-research role is denied BEFORE the cohort query runs', async () => {
    const db: any = fakeDb('receptionist', IDENTIFIED_ROWS());
    await expect(
      svc().runCohort(
        { conditions: [], logic: 'AND' },
        db,
        { accessor: { userId: 'u1', role: 'receptionist' }, tenantId: TENANT },
      ),
    ).rejects.toThrow(/denied|forbidden/i);
    expect(db.seen.some((s: string) => /FROM patients/i.test(s))).toBe(false);
  });

  it('missing accessor fails closed without querying', async () => {
    const db: any = fakeDb('researcher', IDENTIFIED_ROWS());
    let queries = 0;
    const counting: any = { async query(s: string, p: any[]) { queries++; return db.query(s, p); } };
    await expect(
      svc().runCohort({ conditions: [], logic: 'AND' }, counting, { tenantId: TENANT } as any),
    ).rejects.toThrow(/accessor/i);
    expect(queries).toBe(0);
  });

  it('small cells are suppressed by default (no 2-row export)', async () => {
    const db: any = fakeDb('researcher', IDENTIFIED_ROWS().slice(0, 2));
    const res = await svc().runCohort(
      { conditions: [], logic: 'AND' },
      db,
      { accessor: RESEARCHER, tenantId: TENANT },
    );
    expect(res.count).toBe(0);
    expect(res.patients).toEqual([]);
  });

  it('runSavedCohort gates and de-identifies the same way', async () => {
    const db: any = {
      seen: [] as string[],
      async query(sql: string, params: any[]) {
        (this as any).seen.push(sql);
        if (/FROM users/i.test(sql)) return [{ id: 'u1', role: 'researcher', facility_id: null }];
        if (/FROM cohort_definitions/i.test(sql) && /^SELECT/i.test(sql))
          return [{ id: 'c1', criteria: { conditions: [], logic: 'AND' } }];
        if (/UPDATE cohort_definitions/i.test(sql)) return [];
        return IDENTIFIED_ROWS();
      },
    };
    const res = await svc().runSavedCohort('c1', db, { accessor: RESEARCHER, tenantId: TENANT });
    expect(res.count).toBe(6);
    expect(res.patients[0].full_name).toBeUndefined();
    expect(res.patients[0].pseudo_id).toMatch(/^[0-9a-f]{16}$/);
  });
});
