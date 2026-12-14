// R9 / B-016+F-003 RED — discharge countersignature (author≠signer).
//
// Audit: a discharge summary can exist with the signing clinician identical
// to its author, or with no countersignature at all. Fixed: finalise refuses
// (409) when the signer IS the author unless a countersignature by a
// different clinician is on record; self-countersigning is rejected; an
// unknown author fails closed (countersignature required).
import { DischargeDocumentService } from './discharge-document.service';

function mockDb(encounter: any, countersign: any | null) {
  const queries: string[] = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    queries.push(sql.replace(/\s+/g, ' ').slice(0, 90));
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.includes('from medical_records')) return [encounter];
    if (s.includes('from discharge_countersignatures')) {
      return countersign ? [countersign] : [];
    }
    if (s.includes('insert into discharge_countersignatures')) {
      return [{ id: 'cs-1' }];
    }
    if (s.includes('insert into patient_documents')) return [{ id: 'doc-1' }];
    if (s.includes('select sn') || s.includes('from sick_notes')) return [];
    if (s.includes('follow_up')) return [];
    return [];
  });
  return { query, queries };
}

const baseEncounter = {
  id: 'enc-1',
  patient_id: 'p-1',
  first_name: 'Test',
  preferred_language: 'en',
  phone: null,
  created_by: 'doctor-author',
  doctor_id: 'doctor-author',
};

function service(db: any) {
  const minio = { uploadFile: jest.fn(async () => undefined) } as any;
  const sms = { send: jest.fn(async () => undefined) } as any;
  const pdf = { generatePrescriptionPDF: jest.fn() } as any;
  return new DischargeDocumentService(minio, sms, pdf);
}

describe('R9 B-016/F-003 discharge countersignature', () => {
  it('signer identical to author with no countersignature is refused', async () => {
    const db = mockDb(baseEncounter, null);
    await expect(
      service(db as any).finaliseAndSend(db as any, 'enc-1', 'doctor-author', 'app'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('a distinct signer finalises without countersignature', async () => {
    const db = mockDb(baseEncounter, null);
    const res = await service(db as any).finaliseAndSend(db as any, 'enc-1', 'doctor-other', 'app');
    expect(res.documentsCreated).toBeGreaterThan(0);
  });

  it('author-signer with a third-clinician countersignature finalises', async () => {
    const db = mockDb(baseEncounter, {
      id: 'cs-1',
      countersigned_by: 'doctor-second',
    });
    const res = await service(db as any).finaliseAndSend(db as any, 'enc-1', 'doctor-author', 'app');
    expect(res.documentsCreated).toBeGreaterThan(0);
  });

  it('a countersignature by the signer themselves does not unlock finalise', async () => {
    const db = mockDb(baseEncounter, {
      id: 'cs-1',
      countersigned_by: 'doctor-author',
    });
    await expect(
      service(db as any).finaliseAndSend(db as any, 'enc-1', 'doctor-author', 'app'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('countersigning your own authored encounter is rejected', async () => {
    const db = mockDb(baseEncounter, null);
    await expect(
      service(db as any).countersign(
        db as any,
        'enc-1',
        'doctor-author',
        'I reviewed my own work carefully',
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('unknown author fails closed — countersignature required', async () => {
    const db = mockDb({ ...baseEncounter, created_by: null, doctor_id: null }, null);
    await expect(
      service(db as any).finaliseAndSend(db as any, 'enc-1', 'doctor-any', 'app'),
    ).rejects.toMatchObject({ status: 409 });
  });
});
