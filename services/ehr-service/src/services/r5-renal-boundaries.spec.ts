// R5 / FX-015 RED — TS dosing boundaries forward canonical creatinine.
//
// The audit confirmed nephrology.renalDrugDosing, pediatrics.pediatricDosing
// and cdss.service.getDosingRecommendation all forwarded creatinine
// unconverted; a umol/L store value reached a mg/dL calculator. These tests
// pin the single conversion point (renal-function) at each boundary.
import { CdssService } from './cdss.service';
import { NephrologyService } from './nephrology.service';
import { PediatricsService } from './pediatrics.service';

describe('R5 FX-015 dosing boundaries (red)', () => {
  test('getDosingRecommendation converts umol/L to mg/dL before forwarding', async () => {
    const svc = new CdssService();
    const post = jest.fn().mockResolvedValue({ recommended_dose: 400 });
    (svc as any).postWithPolicy = post;
    await svc.getDosingRecommendation({
      drug_name: 'gentamicin',
      patient_age: 40,
      patient_weight_kg: 70,
      patient_gender: 'male',
      serum_creatinine: 88.4,
      serum_creatinine_unit: 'umol/L',
    });
    expect(post).toHaveBeenCalledTimes(1);
    const payload = post.mock.calls[0][2];
    expect(payload.serum_creatinine).toBeCloseTo(1.0, 3);
    expect(payload.serum_creatinine_unit).toBe('mg/dL');
  });

  test('getDosingRecommendation fails closed on ambiguous creatinine (no HTTP)', async () => {
    const svc = new CdssService();
    const post = jest.fn();
    (svc as any).postWithPolicy = post;
    const result = await svc.getDosingRecommendation({
      drug_name: 'gentamicin',
      patient_age: 40,
      patient_weight_kg: 70,
      patient_gender: 'male',
      serum_creatinine: 88.4,
    });
    expect(post).not.toHaveBeenCalled();
    expect(result.recommended_dose).toBeNull();
    expect(JSON.stringify(result.warnings)).toMatch(/unit/i);
  });

  test('nephrology.renalDrugDosing maps creatinine_umol with its unit', async () => {
    const seen: any[] = [];
    const cdss = { getDosingRecommendation: jest.fn(async (p: any) => { seen.push(p); return {}; }) } as any;
    const svc = new NephrologyService({} as any, cdss);
    await svc.renalDrugDosing({ drug_name: 'gentamicin', creatinine_umol: 88.4 });
    expect(seen[0].serum_creatinine).toBe(88.4);
    expect(seen[0].serum_creatinine_unit).toBe('umol/L');
  });

  test('pediatrics.pediatricDosing maps creatinine_umol with its unit', async () => {
    const seen: any[] = [];
    const cdss = { getDosingRecommendation: jest.fn(async (p: any) => { seen.push(p); return {}; }) } as any;
    const svc = new PediatricsService(cdss);
    await svc.pediatricDosing({ drug_name: 'gentamicin', creatinine_umol: 88.4 });
    expect(seen[0].serum_creatinine).toBe(88.4);
    expect(seen[0].serum_creatinine_unit).toBe('umol/L');
  });
});
