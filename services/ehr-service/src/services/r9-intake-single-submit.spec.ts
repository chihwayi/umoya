// R9 / P-004 RED — pre-visit intake single-submission + patient-reported marking.
//
// Audit: resubmission flips consent true→false unauthenticated (the token
// link is the credential by design, so the fix is single-submit, not login),
// and patient-entered allergies/medications never reach the encounter.
// Fixed: completed forms reject resubmission (409, row untouched); unknown/
// expired tokens 404 (same UPDATE was fail-open); syncToEncounter writes
// allergies/medications into medical_records explicitly enveloped as
// {source:'patient-reported', verified:false} — never merged with
// clinician-verified data. The old `UPDATE encounters` targeted a table with
// no provisioning DDL; chief_complaint now lands on medical_records.
import { PreVisitIntakeService } from './pre-visit-intake.service';

const svc = () => new PreVisitIntakeService({} as any, {} as any);

const completedForm = {
  id: 'form-1',
  appointment_id: 'appt-1',
  patient_id: 'p-1',
  completed_at: new Date('2026-01-02T00:00:00Z'),
  treatment_consent: true,
  known_allergies: JSON.stringify([{ allergen: 'Penicillin' }]),
  current_medications: JSON.stringify([{ name: 'Metformin' }]),
  chief_complaint: 'Chest pain',
  address: null,
};

const pendingForm = { ...completedForm, id: 'form-2', completed_at: null };

function mockDb(formRow: any | null) {
  const queries: Array<{ sql: string; params: any[] }> = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    queries.push({ sql: sql.replace(/\s+/g, ' '), params });
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.startsWith('select') && s.includes('pre_visit_intake_forms')) return formRow ? [formRow] : [];
    if (s.startsWith('update pre_visit_intake_forms set address')) return [{ id: formRow?.id ?? null }];
    if (s.startsWith('update pre_visit_intake_forms')) return [];
    if (s.startsWith('update medical_records')) return [{ id: 'enc-1' }];
    if (s.startsWith('update patients')) return [];
    return [];
  });
  return { db: { query } as any, queries };
}

const payload = {
  chiefComplaint: 'Chest pain',
  currentSymptoms: [],
  currentMedications: [{ name: 'Metformin' }],
  knownAllergies: [{ allergen: 'Penicillin' }],
  treatmentConsent: true,
  dataSharingConsent: true,
  smsConsent: false,
};

describe('R9 P-004 single-submission guard', () => {
  it('resubmission after completion is refused and the row is untouched', async () => {
    const { db, queries } = mockDb(completedForm);
    // Second submit tries to flip consent true -> false.
    await expect(
      svc().submitForm(db, 'raw-token', { ...payload, treatmentConsent: false }),
    ).rejects.toMatchObject({ status: 409 });
    expect(queries.some((q) => q.sql.toLowerCase().startsWith('update pre_visit_intake_forms set address'))).toBe(false);
  });

  it('first submission succeeds exactly once', async () => {
    const { db, queries } = mockDb(pendingForm);
    await expect(
      svc().submitForm(db, 'raw-token', payload),
    ).resolves.toMatchObject({ ok: true });
    expect(
      queries.filter((q) => q.sql.toLowerCase().startsWith('update pre_visit_intake_forms set address')),
    ).toHaveLength(1);
  });

  it('unknown or expired tokens fail closed (no blind ok:true)', async () => {
    const { db } = mockDb(null);
    await expect(
      svc().submitForm(db, 'bogus-token', payload),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('R9 P-004 patient-reported propagation', () => {
  it('syncs allergies/medications explicitly marked unverified, never merged', async () => {
    const { db, queries } = mockDb(completedForm);
    await svc().syncToEncounter(db, 'appt-1', 'enc-1');
    const medUpdate = queries.find((q) => q.sql.toLowerCase().startsWith('update medical_records'));
    expect(medUpdate).toBeDefined();
    const [, allergiesJson, medsJson] = medUpdate!.params;
    const allergies = JSON.parse(allergiesJson);
    const meds = JSON.parse(medsJson);
    expect(allergies).toMatchObject({ source: 'patient-reported', verified: false });
    expect(meds).toMatchObject({ source: 'patient-reported', verified: false });
    expect(allergies.items).toEqual([{ allergen: 'Penicillin' }]);
    expect(meds.items).toEqual([{ name: 'Metformin' }]);
    // The old target table (no provisioning DDL) is no longer written.
    expect(
      queries.some((q) => q.sql.toLowerCase().startsWith('update encounters ')),
    ).toBe(false);
  });
});
