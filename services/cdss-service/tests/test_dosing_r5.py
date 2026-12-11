"""R5 / FX-015 RED — renal dosing unit trap, fail-closed, plausibility, eGFR.

Audit evidence:
- B-002: calculate_creatinine_clearance expects mg/dL; EHR stores umol/L.
  88.4 umol/L (= 1.0 mg/dL, normal) -> CrCl ~1.1 mL/min instead of ~97.
- B-003: renal None/<=0 -> standard dose returned unchanged + warning.
- B-004: 700 kg accepted -> 4200 mg gentamicin; 12-18y silent full adult
  dose; hepatic matches only exact strings; no max-dose table; CG applied
  to neonates without warning.
- B-013: no CKD-EPI/Schwartz computation; egfr_equation an uncomputed label.
"""
import math

import pytest

from dosing_calculator import DosingCalculator


@pytest.fixture()
def calc():
    return DosingCalculator()


class TestCreatinineUnitsB002:
    def test_umol_per_l_gives_same_crcl_as_mg_dl(self, calc):
        # Audit repro: 40y male, 70 kg. 88.4 umol/L == 1.0 mg/dL.
        crcl_mgdl = calc.calculate_creatinine_clearance(
            40, 'male', 70, 1.0, serum_creatinine_unit='mg/dL')
        crcl_umol = calc.calculate_creatinine_clearance(
            40, 'male', 70, 88.4, serum_creatinine_unit='umol/L')
        assert crcl_mgdl == pytest.approx(97.2, abs=0.5)
        assert crcl_umol == pytest.approx(crcl_mgdl, abs=0.5)

    def test_explicit_umol_symbol_accepted(self, calc):
        crcl = calc.calculate_creatinine_clearance(
            40, 'male', 70, 88.4, serum_creatinine_unit='\u00b5mol/L')
        assert crcl == pytest.approx(97.2, abs=0.5)

    def test_out_of_range_creatinine_rejected(self, calc):
        with pytest.raises(ValueError):
            calc.calculate_creatinine_clearance(40, 'male', 70, 88.4)  # bare 88.4 as mg/dL is absurd
        with pytest.raises(ValueError):
            calc.calculate_creatinine_clearance(
                40, 'male', 70, 0.0, serum_creatinine_unit='mg/dL')
        with pytest.raises(ValueError):
            calc.calculate_creatinine_clearance(
                40, 'male', 70, 9000.0, serum_creatinine_unit='umol/L')


class TestFailClosedB003:
    def test_unknown_renal_returns_no_dose_for_renally_cleared_drug(self, calc):
        result = calc.adjust_for_renal_function('gentamicin', 400.0, None, None)
        assert result['adjusted_dose'] is None
        assert result['blocked'] is True
        assert result['requiresOverride'] is True

    def test_unknown_renal_non_cleared_drug_unchanged(self, calc):
        result = calc.adjust_for_renal_function('paracetamol', 1000.0, None, None)
        assert result['adjusted_dose'] == 1000.0
        assert result.get('blocked', False) is False

    def test_recommend_dosing_no_renal_data_blocks_cleared_drug(self, calc):
        result = calc.recommend_dosing(
            drug_name='gentamicin', patient_age=40, patient_weight_kg=70,
            patient_gender='male', standard_dose=400.0)
        assert result['recommended_dose'] is None
        assert result.get('blocked', False) is True


class TestPlausibilityB004:
    def test_700kg_rejected(self, calc):
        result = calc.calculate_weight_based_dose('gentamicin', 700.0)
        assert 'errors' in result
        assert result['calculated_dose'] == 0

    def test_12_to_18_warns_not_silent(self, calc):
        result = calc.adjust_for_age(15, 500.0, 'amoxicillin')
        assert any('12' in str(a) or 'dolescent' in str(a) for a in result['adjustments'] + result['warnings'])

    def test_child_pugh_b_reduces_not_silent(self, calc):
        result = calc.recommend_dosing(
            drug_name='diazepam', patient_age=50, patient_weight_kg=70,
            patient_gender='male', eGFR=90, hepatic_function='Child-Pugh B',
            standard_dose=10.0)
        assert result['recommended_dose'] < 10.0
        assert any('Child-Pugh' in str(w) or 'hepatic' in str(w).lower()
                   for w in result['warnings'] + result['adjustments'])

    def test_tenfold_overdose_rejected(self, calc):
        # 4200 mg gentamicin (the audit's 700 kg output) exceeds any sane max.
        result = calc.recommend_dosing(
            drug_name='gentamicin', patient_age=40, patient_weight_kg=700,
            patient_gender='male', eGFR=100, standard_dose=4200.0)
        assert result.get('blocked', False) is True or result['recommended_dose'] == 0

    def test_cockcroft_gault_neonate_warns(self, calc):
        crcl = calc.calculate_creatinine_clearance(
            0, 'male', 3.0, 0.5, serum_creatinine_unit='mg/dL')
        # CG is not validated in neonates/children: value may compute but the
        # paediatric path must warn (asserted on recommend_dosing below).
        result = calc.recommend_dosing(
            drug_name='gentamicin', patient_age=0, patient_weight_kg=3.0,
            patient_gender='male', serum_creatinine=0.5,
            serum_creatinine_unit='mg/dL', standard_dose=15.0)
        assert any('Schwartz' in str(w) or 'validat' in str(w).lower()
                   for w in result['warnings'] + result['adjustments'])


class TestEgfrB013:
    def test_ckd_epi_2021_reference_values(self, calc):
        # Inker et al., NEJM 2021 (race-free CKD-EPI): spot-check vectors.
        assert calc.calculate_egfr_ckd_epi_2021(55, 'male', 1.0, 'mg/dL') == pytest.approx(88.6, abs=1.0)
        assert calc.calculate_egfr_ckd_epi_2021(55, 'female', 0.9, 'mg/dL') == pytest.approx(76.3, abs=1.0)

    def test_ckd_epi_unit_handling(self, calc):
        a = calc.calculate_egfr_ckd_epi_2021(55, 'male', 1.0, 'mg/dL')
        b = calc.calculate_egfr_ckd_epi_2021(55, 'male', 88.4, 'umol/L')
        assert b == pytest.approx(a, abs=0.5)

    def test_schwartz_reference(self, calc):
        # Schwartz bedside 2009: eGFR = 0.413 * height(cm) / Scr(mg/dL).
        assert calc.calculate_egfr_schwartz(120.0, 0.6, 'mg/dL') == pytest.approx(82.6, abs=0.5)

    def test_egfr_rejects_garbage(self, calc):
        with pytest.raises(ValueError):
            calc.calculate_egfr_ckd_epi_2021(55, 'male', -1.0, 'mg/dL')
        with pytest.raises(ValueError):
            calc.calculate_egfr_schwartz(0.0, 0.6, 'mg/dL')
