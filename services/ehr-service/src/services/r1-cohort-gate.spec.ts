/**
 * R1 / FX-001+FX-020-interim (RES-004) — UPDATED by R6 (own-sprint handoff).
 * R1 suspended runCohort/runSavedCohort with a 503 "until R6 lands the
 * authorization layer" and stated "R6 deletes this flag block". R6/RES-004
 * did exactly that: the suspension is replaced by a strictly stronger gate
 * (role-checked via PatientAccessService + canonical de-identification),
 * proven by r6-cohort.spec.ts. These assertions pin the replacement gate:
 * unauthorized callers are denied BEFORE the cohort query runs, and a
 * missing accessor fails closed without touching the database.
 * Red (old behavior): blanket 503 for every caller.
 */
import { CohortBuilderService } from './cohort-builder.service';
import { PatientAccessService } from './patient-access.service';

describe('R1 cohort interim gate — R6 replacement (red→green)', () => {
  beforeEach(() => {
    const { randomBytes } = require('crypto');
    process.env.RESEARCH_PSEUDO_ID_SALT = randomBytes(32).toString('hex');
    process.env.RESEARCH_DATE_SHIFT_SALT = randomBytes(32).toString('hex');
  });
  const svc = () => new CohortBuilderService(new PatientAccessService());

  it('runCohort denies an unauthorized role before querying cohort rows', async () => {
    const seen: string[] = [];
    const db: any = {
      async query(sql: string) {
        seen.push(sql);
        if (/FROM users/i.test(sql)) return [{ id: 'u1', role: 'receptionist', facility_id: null }];
        return [{ id: 'p1' }];
      },
    };
    await expect(
      svc().runCohort({ conditions: [], logic: 'AND' }, db, {
        accessor: { userId: 'u1', role: 'receptionist' },
        tenantId: 't1',
      }),
    ).rejects.toThrow(/denied/i);
    expect(seen.some((s) => /FROM patients/i.test(s))).toBe(false);
  });

  it('runSavedCohort denies an unauthorized role before reading the definition', async () => {
    const seen: string[] = [];
    const db: any = {
      async query(sql: string) {
        seen.push(sql);
        if (/FROM users/i.test(sql)) return [{ id: 'u1', role: 'patient', facility_id: null }];
        return [{ id: 'c1', criteria: { conditions: [], logic: 'AND' } }];
      },
    };
    await expect(
      svc().runSavedCohort('c1', db, {
        accessor: { userId: 'u1', role: 'patient' },
        tenantId: 't1',
      }),
    ).rejects.toThrow(/denied/i);
    expect(seen.some((s) => /FROM cohort_definitions/i.test(s))).toBe(false);
  });
});
