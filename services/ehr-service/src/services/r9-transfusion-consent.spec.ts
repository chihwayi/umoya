// R9 / E2E-002 RED — transfusion consent gate + emergency override capture.
//
// Audit: a blood-product order proceeds with no consent check. Fixed: the
// order requires recorded consent (consentObtained + obtained-by) OR a
// role-checked, reasoned (≥20 chars), audited emergency override that stamps
// who/why on the row (reusing R4's override mechanism, not a fourth one).
// Starting a transfusion on an order with neither also fails closed, so
// pre-gate legacy rows cannot be administered silently.
import { BloodBankService } from './blood-bank.service';

function mockDb(existing: any = null) {
  let saved: any = null;
  const repo = {
    create: (x: any) => ({ ...x }),
    save: jest.fn(async (x: any) => {
      saved = x;
      return { id: 'tx-1', ...x };
    }),
    findOne: jest.fn(async () => existing),
  };
  return { db: { getRepository: () => repo } as any, repo, saved: () => saved };
}

const baseOrder = {
  patientId: 'p-1',
  inventoryId: 'inv-1',
  bloodType: 'O+',
};

describe('R9 E2E-002 transfusion consent gate', () => {
  it('an order with no consent and no override is refused', async () => {
    const { db, repo } = mockDb();
    await expect(
      new BloodBankService().orderTransfusion({ ...baseOrder }, 'doctor-1', db, {
        role: 'doctor',
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('an order with recorded consent proceeds', async () => {
    const { db, repo } = mockDb();
    const saved: any = await new BloodBankService().orderTransfusion(
      { ...baseOrder, consentObtained: true, consentObtainedById: 'nurse-2' },
      'doctor-1',
      db,
      { role: 'doctor' },
    );
    expect(saved.transfusionStatus).toBe('ordered');
    expect(repo.save).toHaveBeenCalled();
  });

  it('claimed consent without an obtained-by identity is refused', async () => {
    const { db, repo } = mockDb();
    await expect(
      new BloodBankService().orderTransfusion(
        { ...baseOrder, consentObtained: true },
        'doctor-1',
        db,
        { role: 'doctor' },
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('a reasoned doctor emergency override proceeds and stamps who/why', async () => {
    const { db } = mockDb();
    const saved: any = await new BloodBankService().orderTransfusion({ ...baseOrder }, 'doctor-1', db, {
      role: 'doctor',
      emergencyOverride: { reason: 'Exsanguinating hemorrhage, no time for consent process' },
    });
    expect(saved.transfusionStatus).toBe('ordered');
    expect(saved.emergencyOverrideBy).toBe('doctor-1');
    expect(saved.emergencyOverrideReason).toContain('Exsanguinating');
  });

  it('an override with a short reason is refused', async () => {
    const { db, repo } = mockDb();
    await expect(
      new BloodBankService().orderTransfusion({ ...baseOrder }, 'doctor-1', db, {
        role: 'doctor',
        emergencyOverride: { reason: 'urgent' },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('an override by a non-doctor role is refused', async () => {
    const { db, repo } = mockDb();
    await expect(
      new BloodBankService().orderTransfusion({ ...baseOrder }, 'nurse-9', db, {
        role: 'nurse',
        emergencyOverride: { reason: 'Exsanguinating hemorrhage, no time for consent process' },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('starting a transfusion with neither consent nor override is refused', async () => {
    const { db } = mockDb({
      id: 'tx-legacy',
      transfusionStatus: 'ordered',
      consentObtained: false,
    });
    await expect(
      new BloodBankService().startTransfusion('tx-legacy', 'nurse-9', {}, db),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('starting a consented order proceeds', async () => {
    const { db } = mockDb({
      id: 'tx-1',
      transfusionStatus: 'ordered',
      consentObtained: true,
      consentObtainedById: 'nurse-2',
    });
    const saved: any = await new BloodBankService().startTransfusion('tx-1', 'nurse-9', {}, db);
    expect(saved.transfusionStatus).toBe('in_progress');
  });
});
