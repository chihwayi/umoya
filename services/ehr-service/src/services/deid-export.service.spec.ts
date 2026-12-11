// R6 STALE-SPEC REPAIR (own sprint): the legacy contract asserted here
// encoded RES-001's bugs (month-level dates, raw age handling, no accessor,
// 12-key list). The canonical mechanism replaced it: year-only dates,
// age_band with 90+ cap, required accessor/tenant, superset drop-list.
import { randomBytes } from 'crypto';
import { DeidExportService } from './deid-export.service';

const ACCESSOR = { userId: 'u1', role: 'researcher' };
const TENANT = 'tenant-test';

function salts() {
  process.env.RESEARCH_PSEUDO_ID_SALT = randomBytes(32).toString('hex');
  process.env.RESEARCH_DATE_SHIFT_SALT = randomBytes(32).toString('hex');
}

describe('DeidExportService (R6 canonical contract)', () => {
  beforeEach(() => {
    salts();
  });

  const ctx = () => ({ accessor: ACCESSOR, tenantId: TENANT });

  it('removes national_id and full_name, keeps non-PHI fields', () => {
    const svc = new DeidExportService();
    const result = svc.deidentifyRecord(
      { patient_id: 'p1', national_id: '12345', full_name: 'John Doe', sex: 'M', art_status: 'on_art' },
      ctx(),
    );
    expect(result.national_id).toBeUndefined();
    expect(result.full_name).toBeUndefined();
    expect(result.sex).toBe('M');
    expect(result.art_status).toBe('on_art');
  });

  it('generalises age 33 to 5-year band 30-34 in age_band', () => {
    const svc = new DeidExportService();
    const result = svc.deidentifyRecord({ patient_id: 'p1', age: 33, sex: 'F' }, ctx());
    expect(result.age).toBeUndefined();
    expect(result.age_band).toBe('30-34');
  });

  it('generalises dates to year only (Safe Harbor)', () => {
    const svc = new DeidExportService();
    const result = svc.deidentifyRecord({ patient_id: 'p1', visit_date: '2026-05-17', sex: 'M' }, ctx());
    expect(result.visit_date).toBe('2026');
  });

  it('replaces age >= 90 with "90+" to prevent re-identification', () => {
    const svc = new DeidExportService();
    const result = svc.deidentifyRecord({ patient_id: 'p1', age: 93 }, ctx());
    expect(result.age_band).toBe('90+');
  });
});
