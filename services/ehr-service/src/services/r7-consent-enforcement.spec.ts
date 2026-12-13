// R7 / S-010 RED — one central consent-enforcement point.
//
// Audit: "Consent recorded but never enforced on any access path" —
// reads, FHIR export, DHIS2 push, interop pulls, and LLM calls proceed
// regardless of consent state. R6 built the consent RECORDS
// (patient_consent_records + hasActiveConsent); R2 built the
// authorization layer (PatientAccessService). This spec pins the
// ENFORCEMENT point that reuses both: required accessor (missing
// throws, R2 lesson), fail-closed denial, no third parallel mechanism.
import { ConsentEnforcementService } from './consent-enforcement.service';

const accessor = { userId: 'u-1', role: 'doctor', facilityId: 'f-1' };

function dbWith(grants: Array<{ consent_type: string }>) {
  return {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('patient_consent_records')) {
        return grants.map((g) => ({ cnt: 1, ...g }));
      }
      return [];
    }),
  };
}

describe('R7 S-010 central consent enforcement', () => {
  it('requires an accessor (missing accessor throws, no anonymous check)', async () => {
    const svc = new ConsentEnforcementService();
    await expect(
      svc.requireConsent(dbWith([]), undefined as any, 'p-1', 'data-sharing', 'test'),
    ).rejects.toThrow(/accessor/i);
  });

  it('denies when no consent is recorded (fail closed, never paperwork-only)', async () => {
    const svc = new ConsentEnforcementService();
    const db = dbWith([]);
    // hasActiveConsent counts rows: zero rows -> COUNT 0. Simulate:
    (db as any).query = jest.fn(async () => [{ cnt: 0 }]);
    const check = await svc.checkConsent(db, 'p-1', 'data-sharing');
    expect(check.allowed).toBe(false);
    await expect(
      svc.requireConsent(db, accessor, 'p-1', 'data-sharing', 'dhis2-push'),
    ).rejects.toThrow(/consent/i);
  });

  it('allows data-sharing/research/export on an active data_sharing_research grant', async () => {
    const svc = new ConsentEnforcementService();
    const db = dbWith([{ consent_type: 'data_sharing_research' }]);
    // COUNT query returns [{cnt:1}] when the mock rows exist:
    (db as any).query = jest.fn(async () => [{ cnt: 1 }]);
    for (const scope of ['data-sharing', 'research', 'export'] as const) {
      const check = await svc.checkConsent(db, 'p-1', scope);
      expect(check.allowed).toBe(true);
    }
  });

  it('gates AI processing on its own grant (no grant -> deny, not fail-open)', async () => {
    const svc = new ConsentEnforcementService();
    const denied: any = { query: jest.fn(async () => [{ cnt: 0 }]) };
    expect((await svc.checkConsent(denied, 'p-1', 'ai-processing')).allowed).toBe(false);
    const granted: any = { query: jest.fn(async () => [{ cnt: 1 }]) };
    expect((await svc.checkConsent(granted, 'p-1', 'ai-processing')).allowed).toBe(true);
  });

  it('denies when the check itself errors (fail closed)', async () => {
    const svc = new ConsentEnforcementService();
    const broken: any = {
      query: jest.fn(async () => {
        throw new Error('db down');
      }),
    };
    const check = await svc.checkConsent(broken, 'p-1', 'data-sharing');
    expect(check.allowed).toBe(false);
    expect(check.reason).toMatch(/check-error/i);
  });
});
