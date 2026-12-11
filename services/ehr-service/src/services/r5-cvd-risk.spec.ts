// R5 / FX-027 (B-014) RED — one Framingham implementation, no dead cap,
// no validated claim.
//
// Audit: CDSS Python (simplified multipliers + 40% cap) and an EHR-side
// points-table risk-map coexist and diverge; the EHR map has a dead cap and
// neither is validated. Converge on ONE algorithm (Framingham ATP III
// points-table, Wilson et al. 1998 / NIH ATP III) implemented once per side
// with cross-validated parity, remove the dead cap by covering the top
// category honestly, require real inputs (no age-50/SBP-120 defaults), and
// label the output an unvalidated estimate.
import { framinghamRisk, FraminghamInputs } from './cvd-risk';

const SMOKER: FraminghamInputs = {
  age: 55, gender: 'male', smoker: true, sbp: 140, treated: true,
  totalCholesterolMmolL: 6.2, hdlMmolL: 1.0,
};

describe('R5 FX-027 single implementation (red)', () => {
  test('known ATP III vector: 55M smoker SBP140-treated TC6.2 HDL1.0 is high', () => {
    const r = framinghamRisk(SMOKER);
    expect(r.points).toBeGreaterThanOrEqual(17);
    expect(r.riskCategory).toBe('high');
    expect(r.riskPercent).toBeGreaterThanOrEqual(20);
  });

  test('top risk category is reachable and labelled, not dead-capped', () => {
    const r = framinghamRisk({ ...SMOKER, age: 75, sbp: 180, hdlMmolL: 0.8 });
    expect(r.points).toBeGreaterThanOrEqual(17);
    expect(r.riskCategory).toBe('high');
    expect(r.riskPercent).toBe(30);
    expect(r.label).toBe('>=30%');
  });

  test('low-risk vector stays low', () => {
    const r = framinghamRisk({
      age: 40, gender: 'female', smoker: false, sbp: 110, treated: false,
      totalCholesterolMmolL: 4.5, hdlMmolL: 1.6,
    });
    expect(r.riskCategory).toBe('low');
  });

  test('missing inputs are insufficient-data, never silent defaults', () => {
    expect(() =>
      framinghamRisk({ age: null as any, gender: 'male', smoker: false, sbp: 120, treated: false, totalCholesterolMmolL: 5, hdlMmolL: 1.2 }),
    ).toThrow(/insufficient/i);
  });

  test('output carries the unvalidated-estimate label', () => {
    const r = framinghamRisk(SMOKER);
    expect(r.label).toBeDefined();
    expect(r.disclaimer).toMatch(/unvalidated/i);
    expect(r.disclaimer).toMatch(/not.*(triage|clinical decision)/i);
  });
});
