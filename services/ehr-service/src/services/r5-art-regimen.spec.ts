// R5 / FX-016 RED — DTG/INSTI failure detection, WHO second-line, DTG BID.
//
// Audit B-008: RESISTANCE_RULES INSTI rule only matches RAL; DTG failure is
// invisible; recommendRegimenSwitch's default hardcodes "low" regardless of
// assessed risk. B-010: NNRTI-failure second line defaults to ATV/r instead
// of WHO DTG-based guidance; no actionable DTG 50 mg BID output for
// rifampicin co-administration.
import { HivResistanceService } from './hiv-resistance.service';

const svc = new HivResistanceService();

function failingOnDTG() {
  return {
    currentRegimen: 'TDF+3TC+DTG',
    regimenDurationMonths: 18,
    recentVl: 7000,
    previousVl: null,
  };
}

describe('R5 FX-016 DTG/INSTI failure detection (red)', () => {
  test('DTG failure at 18 months is detected as INSTI risk, not invisible', () => {
    const a = svc.assessResistance(failingOnDTG());
    expect(['moderate', 'high']).toContain(a.instiRisk);
    expect(a.overallRisk).not.toBe('low');
  });

  test('INSTI class rule matches DTG regimens (raltegravir still matched)', () => {
    const ral = svc.assessResistance({
      currentRegimen: 'ABC+3TC+RAL',
      regimenDurationMonths: 8,
      recentVl: 5000,
      previousVl: null,
    });
    expect(['moderate', 'high']).toContain(ral.instiRisk);
  });

  test('default branch echoes assessed risk, never hardcodes low', () => {
    const a = svc.assessResistance(failingOnDTG());
    const rec = svc.recommendRegimenSwitch({
      currentRegimen: 'TDF+3TC+DTG',
      resistanceAssessment: a,
      isPregnant: false,
      creatinine: 1.0,
      isThirdLine: false,
    });
    expect(rec.recommendation.toLowerCase()).not.toContain('resistance risk is low');
    expect(rec.recommendation.toLowerCase()).toContain(a.overallRisk);
  });
});

describe('R5 FX-016 WHO second-line + DTG BID (red)', () => {
  function nnrtiFailure() {
    return svc.assessResistance({
      currentRegimen: 'TDF+3TC+EFV',
      regimenDurationMonths: 14,
      recentVl: 25000,
      previousVl: null,
    });
  }

  test('NNRTI failure second line is DTG-based per WHO 2021, not ATV/r', () => {
    const rec = svc.recommendRegimenSwitch({
      currentRegimen: 'TDF+3TC+EFV',
      resistanceAssessment: nnrtiFailure(),
      isPregnant: false,
      creatinine: 1.0,
      isThirdLine: false,
    });
    expect(rec.recommendation).toMatch(/DTG/);
    expect(rec.recommendation).not.toMatch(/ATV/);
  });

  test('rifampicin co-administration yields actionable DTG 50 mg BID dosing', () => {
    const rec = svc.recommendRegimenSwitch({
      currentRegimen: 'TDF+3TC+DTG',
      resistanceAssessment: svc.assessResistance(failingOnDTG()),
      isPregnant: false,
      creatinine: 1.0,
      isThirdLine: false,
      onRifampicin: true,
    });
    expect(rec.recommendation).toMatch(/50\s?mg.*twice daily|twice daily.*DTG|DTG.*BID/i);
  });
});
