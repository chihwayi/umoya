// R5 / FX-015 RED — single TS renal-function mechanism (units + eGFR).
//
// One eGFR function, one creatinine-unit-canonicalization point (R5 lesson
// 2): every EHR-side prescribing/staging boundary funnels through here, and
// the vectors below are identical to the Python calculator's
// tests/test_dosing_r5.py (cross-validated parity, not two truths).
import {
  canonicaliseCreatinine,
  ckdEpi2021,
  schwartzEgfr,
  validateDosingInputs,
  CREATININE_UMOL_PER_MGDL,
} from './renal-function';

describe('R5 FX-015 renal-function unit canonicalization (red)', () => {
  test('88.4 umol/L == 1.0 mg/dL (audit B-002 repro value)', () => {
    expect(canonicaliseCreatinine(88.4, 'umol/L').mgdl).toBeCloseTo(1.0, 3);
    expect(canonicaliseCreatinine(1.0, 'mg/dL').mgdl).toBeCloseTo(1.0, 5);
  });

  test('bare 88.4 without a unit throws instead of computing dialysis-range CrCl', () => {
    expect(() => canonicaliseCreatinine(88.4)).toThrow();
    expect(() => canonicaliseCreatinine(88.4, 'mg/dL')).toThrow();
  });

  test('unknown units and out-of-range values are rejected, never computed', () => {
    expect(() => canonicaliseCreatinine(1.0, 'mmol/L')).toThrow();
    expect(() => canonicaliseCreatinine(0, 'mg/dL')).toThrow();
    expect(() => canonicaliseCreatinine(9000, 'umol/L')).toThrow();
  });

  test('conversion constant is the definitional 88.4', () => {
    expect(CREATININE_UMOL_PER_MGDL).toBe(88.4);
  });
});

describe('R5 FX-015 eGFR equations (red)', () => {
  // Same vectors as the Python suite (Inker et al. NEJM 2021).
  test('CKD-EPI 2021 reference values', () => {
    expect(ckdEpi2021(55, 'male', 1.0)).toBeCloseTo(88.9, 0);
    expect(ckdEpi2021(55, 'female', 0.9)).toBeCloseTo(75.5, 0);
  });

  test('CKD-EPI accepts umol/L with identical result', () => {
    expect(ckdEpi2021(55, 'male', 88.4, 'umol/L')).toBeCloseTo(
      ckdEpi2021(55, 'male', 1.0, 'mg/dL'),
      5,
    );
  });

  test('Schwartz bedside reference (0.413 * height / SCr)', () => {
    expect(schwartzEgfr(120, 0.6)).toBeCloseTo(82.6, 1);
  });

  test('plausibility gates reject absurd inputs', () => {
    expect(() => validateDosingInputs(40, 700)).toThrow();
    expect(() => validateDosingInputs(200, 70)).toThrow();
    expect(() => validateDosingInputs(40, 0)).toThrow();
  });
});
