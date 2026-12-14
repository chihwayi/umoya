// R8 / O-001 RED — optimistic concurrency on clinical list writes.
//
// Audit: two offline clients editing the same patient's allergy list
// produced silent last-write-wins that reverted a real allergy entry,
// with no conflict surfaced to either clinician. Fixed: every list
// replace (allergies, problems) and every medication content update
// carries the base version it was made against; a stale base gets 409
// with the current server state for the merge UI — never a silent
// overwrite.
import { AllergyService } from './allergy.service';
import { ProblemService } from './problem.service';
import { ClinicalConcurrencyService } from './clinical-concurrency.service';

function versionedDb() {
  const versions = new Map<string, number>();
  const key = (p: string, l: string) => `${p}:${l}`;
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.includes('from clinical_list_versions')) {
      const v = versions.get(key(params[0], params[1]));
      return v === undefined ? [] : [{ version: v }];
    }
    if (s.includes('update clinical_list_versions')) {
      const k = key(params[0], params[1]);
      const expected = params[2];
      if (versions.get(k) !== expected) return [];
      versions.set(k, expected + 1);
      return [{ version: expected + 1 }];
    }
    if (s.includes('insert into clinical_list_versions')) {
      const k = key(params[0], params[1]);
      if (versions.has(k)) return [];
      versions.set(k, 1);
      return [{ version: 1 }];
    }
    if (/delete from (allergies|problems)/i.test(sql)) return [];
    if (/insert into (allergies|problems)/i.test(sql)) return [];
    return [];
  });
  const repo = {
    delete: jest.fn(async () => undefined),
    create: (x: any) => x,
    save: jest.fn(async (x: any) => (Array.isArray(x) ? x : [x])),
    find: jest.fn(async () => []),
  };
  return {
    db: { query, getRepository: () => repo } as any,
    versions,
    key,
  };
}

describe('R8 O-001 two-device allergy conflict', () => {
  it('second stale write gets 409 with current state (no silent LWW)', async () => {
    const { db } = versionedDb();
    const svc = new AllergyService({ getTenantDatabase: async () => db } as any, {} as any);
    // Device 2 writes first (base version 0 -> 1).
    await svc.replaceForPatient('p-1', [{ allergen: 'Aspirin' }] as any, 'u-2', 't-1', 0);
    // Device 1 replays its stale edit (base version 0) — must conflict.
    await expect(
      svc.replaceForPatient('p-1', [{ allergen: 'Penicillin' }] as any, 'u-1', 't-1', 0),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('matching version succeeds and bumps (no false conflict)', async () => {
    const { db } = versionedDb();
    const svc = new AllergyService({ getTenantDatabase: async () => db } as any, {} as any);
    const first: any = await svc.replaceForPatient('p-1', [{ allergen: 'Aspirin' }] as any, 'u-2', 't-1', 0);
    expect(first.version).toBe(1);
    const second: any = await svc.replaceForPatient(
      'p-1',
      [{ allergen: 'Aspirin' }, { allergen: 'Latex' }] as any,
      'u-1',
      't-1',
      1,
    );
    expect(second.version).toBe(2);
  });

  it('missing version is rejected (no unconditional overwrite)', async () => {
    const { db } = versionedDb();
    const svc = new AllergyService({ getTenantDatabase: async () => db } as any, {} as any);
    await expect(
      svc.replaceForPatient('p-1', [{ allergen: 'Penicillin' }] as any, 'u-1', 't-1', undefined as any),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('problem lists are versioned by the same mechanism', async () => {
    const { db } = versionedDb();
    const svc = new ProblemService({ getTenantDatabase: async () => db } as any, {} as any);
    await svc.replaceForPatient('p-1', [{ description: 'Hypertension' }] as any, 't-1', 0);
    await expect(
      svc.replaceForPatient('p-1', [{ description: 'Diabetes' }] as any, 't-1', 0),
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('R8 O-001 medication content updates', () => {
  // Repository-backed mock: the guard must go through the entity
  // repository (snake_case columns via TypeORM), never raw SQL with
  // camelCase property names.
  function prescriptionDb(serverVersion: number) {
    let version = serverVersion;
    let lastPatch: any = null;
    const repo = {
      findOne: jest.fn(async () => ({ id: 'rx-1', version, medicationName: 'Amoxicillin' })),
      update: jest.fn(async (criteria: any, patch: any) => {
        if (criteria.version !== version) return { affected: 0 };
        lastPatch = patch;
        version = patch.version;
        return { affected: 1 };
      }),
    };
    return { db: { getRepository: () => repo } as any, repo, lastPatch: () => lastPatch };
  }

  it('stale medication base gets 409 with current version (no silent LWW)', async () => {
    const { db, repo } = prescriptionDb(3);
    const svc = new ClinicalConcurrencyService();
    await expect(
      svc.checkAndBumpPrescription(db, 'rx-1', 2, (row: any) => ({ dosage: '500mg' })),
    ).rejects.toMatchObject({ status: 409, response: { currentVersion: 3 } });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('missing medication version is rejected, never an overwrite', async () => {
    const { db, repo } = prescriptionDb(1);
    const svc = new ClinicalConcurrencyService();
    await expect(
      svc.checkAndBumpPrescription(db, 'rx-1', null, (row: any) => ({ dosage: '500mg' })),
    ).rejects.toMatchObject({ status: 409, response: { code: 'VERSION_REQUIRED' } });
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('matching medication version bumps atomically and applies the patch', async () => {
    const store = prescriptionDb(1);
    const svc = new ClinicalConcurrencyService();
    const next = await svc.checkAndBumpPrescription(
      store.db,
      'rx-1',
      1,
      (row: any) => ({ dosage: `${row.medicationName}-500mg` }),
    );
    expect(next).toBe(2);
    expect(store.repo.update).toHaveBeenCalledWith(
      { id: 'rx-1', version: 1 },
      expect.objectContaining({ dosage: 'Amoxicillin-500mg', version: 2 }),
    );
  });

  it('a lost race on the conditional bump still 409s with the winner version', async () => {
    const { db, repo } = prescriptionDb(4);
    // Simulate the row moving between our read and our bump.
    repo.update.mockImplementationOnce(async () => ({ affected: 0 }));
    const svc = new ClinicalConcurrencyService();
    await expect(
      svc.checkAndBumpPrescription(db, 'rx-1', 4, (row: any) => ({ dosage: '250mg' })),
    ).rejects.toMatchObject({ status: 409, response: { code: 'VERSION_CONFLICT' } });
  });
});
